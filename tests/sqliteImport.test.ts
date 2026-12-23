import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { PGlite } from '@electric-sql/pglite'
import { asc } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import * as postgresSchema from '~~/server/database/postgres/schema'
import { databaseMigrationsFolder, importExistingSqlite, openDatabase, type AppDatabase } from '~~/server/utils/db'
import { importSqliteIntoPostgres, resolveSqliteImportMode } from '~~/server/utils/sqliteImport'

const tempDir = mkdtempSync(join(tmpdir(), 'poe2-sqlite-import-'))
const clients: PGlite[] = []
let fileIndex = 0

afterEach(async () => {
  await Promise.all(clients.splice(0).map(client => client.close()))
})

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true })
})

async function createPostgres(): Promise<AppDatabase> {
  const client = new PGlite()
  clients.push(client)
  const db = drizzle({ client })
  await migrate(db, { migrationsFolder: databaseMigrationsFolder('postgres') })
  return db
}

function nextPath(): string {
  return join(tempDir, `source-${fileIndex++}.sqlite`)
}

async function createCurrentSqlite(): Promise<string> {
  const path = nextPath()
  const handle = await openDatabase({ dialect: 'sqlite', path })
  await handle.db.insert(handle.tables.snapshots).values([
    { league: 'Standard', type: 'Currency', t: 1_767_225_600_000, rates: { divine: 1, chaos: 0.03 }, volumes: { divine: 10 } },
    { league: 'Standard', type: 'Currency', t: 1_767_229_200_000, rates: { divine: 1, chaos: 0.04 } }
  ])
  await handle.db.insert(handle.tables.trackedItemQuotes).values({
    league: 'Standard',
    profileId: 'belt',
    updatedAt: 1_767_225_600_000,
    price: 0.123456789,
    listingCount: 4,
    sampleCount: null,
    totalMatches: 12
  })
  await handle.close()
  const raw = new DatabaseSync(path)
  raw.prepare('INSERT INTO snapshots (league, type, t, rates) VALUES (?, ?, ?, ?)').run('Standard', 'TrackedBases', 1, '{"divine":1}')
  raw.prepare('INSERT INTO snapshots (league, type, t, rates) VALUES (?, ?, ?, ?)').run('Standard', 'Currency', 2, 'not json')
  raw.close()
  return path
}

describe.skipIf(process.env.TEST_DATABASE !== 'postgres')('SQLite to PostgreSQL import', () => {
  it('parses the opt-in flag', () => {
    expect(resolveSqliteImportMode({})).toBe('unset')
    expect(resolveSqliteImportMode({ NUXT_DATABASE_IMPORT_SQLITE: ' ' })).toBe('unset')
    expect(resolveSqliteImportMode({ NUXT_DATABASE_IMPORT_SQLITE: 'false' })).toBe('disabled')
    for (const value of ['true', ' TRUE ', '1', 'yes', 'on']) {
      expect(resolveSqliteImportMode({ NUXT_DATABASE_IMPORT_SQLITE: value })).toBe('enabled')
    }
  })

  it('does nothing without a SQLite file', async () => {
    const db = await createPostgres()
    const result = await importSqliteIntoPostgres({ db, tables: postgresSchema, sqlitePath: join(tempDir, 'missing.sqlite'), enabled: true })
    expect(result.status).toBe('no-source')
  })

  it('only reports existing SQLite data when the flag is off', async () => {
    const db = await createPostgres()
    const sqlitePath = await createCurrentSqlite()
    const result = await importSqliteIntoPostgres({ db, tables: postgresSchema, sqlitePath, enabled: false })
    expect(result.status).toBe('disabled')
    expect(await db.select().from(postgresSchema.snapshots)).toHaveLength(0)
  })

  it('imports snapshots and quotes once into an empty database', async () => {
    const db = await createPostgres()
    const sqlitePath = await createCurrentSqlite()
    const result = await importSqliteIntoPostgres({ db, tables: postgresSchema, sqlitePath, enabled: true })
    expect(result).toEqual({ status: 'imported', snapshots: 2, quotes: 1, skipped: 2 })

    const snapshots = await db.select().from(postgresSchema.snapshots).orderBy(asc(postgresSchema.snapshots.t))
    expect(snapshots).toEqual([
      { league: 'Standard', type: 'Currency', t: 1_767_225_600_000, rates: { divine: 1, chaos: 0.03 }, volumes: { divine: 10 }, source: null },
      { league: 'Standard', type: 'Currency', t: 1_767_229_200_000, rates: { divine: 1, chaos: 0.04 }, volumes: null, source: null }
    ])
    expect(await db.select().from(postgresSchema.trackedItemQuotes)).toEqual([{
      league: 'Standard',
      profileId: 'belt',
      updatedAt: 1_767_225_600_000,
      price: 0.123456789,
      listingCount: 4,
      sampleCount: null,
      totalMatches: 12,
      icon: null
    }])

    expect(await db.select().from(postgresSchema.appMeta)).toEqual([{ key: 'sqlite_import_completed_at', value: expect.any(String) }])

    const again = await importSqliteIntoPostgres({ db, tables: postgresSchema, sqlitePath, enabled: true })
    expect(again.status).toBe('already-imported')
    expect((await importSqliteIntoPostgres({ db, tables: postgresSchema, sqlitePath, enabled: false })).status).toBe('already-imported')
    expect(await db.select().from(postgresSchema.snapshots)).toHaveLength(2)
  })

  it('merges into a database that already received new snapshots and keeps its rows', async () => {
    const db = await createPostgres()
    const sqlitePath = await createCurrentSqlite()
    await db.insert(postgresSchema.snapshots).values([
      { league: 'Standard', type: 'Currency', t: 1_767_229_200_000, rates: { divine: 1, chaos: 0.05 } },
      { league: 'Standard', type: 'Currency', t: 1_767_232_800_000, rates: { divine: 1, chaos: 0.06 } }
    ])
    await db.insert(postgresSchema.trackedItemQuotes).values({ league: 'Standard', profileId: 'belt', updatedAt: 1_767_300_000_000, price: 0.9 })

    const result = await importSqliteIntoPostgres({ db, tables: postgresSchema, sqlitePath, enabled: true })
    expect(result.status).toBe('imported')
    const snapshots = await db.select().from(postgresSchema.snapshots).orderBy(asc(postgresSchema.snapshots.t))
    expect(snapshots.map(row => [row.t, row.rates.chaos])).toEqual([
      [1_767_225_600_000, 0.03],
      [1_767_229_200_000, 0.05],
      [1_767_232_800_000, 0.06]
    ])
    expect((await db.select().from(postgresSchema.trackedItemQuotes))[0]?.price).toBe(0.9)
  })

  it('replaces calculated snapshots with imported provider snapshots', async () => {
    const db = await createPostgres()
    const sqlitePath = await createCurrentSqlite()
    await db.insert(postgresSchema.snapshots).values([
      { league: 'Standard', type: 'Currency', t: 1_767_229_200_000, rates: { divine: 1, chaos: 0.05 }, source: 'ggg' }
    ])
    await importSqliteIntoPostgres({ db, tables: postgresSchema, sqlitePath, enabled: true })
    const snapshots = await db.select().from(postgresSchema.snapshots).orderBy(asc(postgresSchema.snapshots.t))
    expect(snapshots.map(row => [row.rates.chaos, row.source])).toEqual([[0.03, null], [0.04, null]])
  })

  it('imports legacy SQLite files without volumes and with tracked_base_quotes', async () => {
    const db = await createPostgres()
    const sqlitePath = nextPath()
    const raw = new DatabaseSync(sqlitePath)
    raw.exec(`
      CREATE TABLE snapshots (league text, type text, t integer, rates text);
      CREATE TABLE tracked_base_quotes (league text, profile_id text, updated_at integer, price real, listing_count integer, sample_count integer, total_matches integer);
      INSERT INTO snapshots VALUES ('Standard', 'Currency', 1000, '{"divine":1}');
      INSERT INTO tracked_base_quotes VALUES ('Standard', 'heavy-belt', 1234, 0.5, 10, 4, 12);
    `)
    raw.close()
    const result = await importSqliteIntoPostgres({ db, tables: postgresSchema, sqlitePath, enabled: true })
    expect(result).toEqual({ status: 'imported', snapshots: 1, quotes: 1, skipped: 0 })
  })

  it('treats an empty SQLite file as nothing to import', async () => {
    const db = await createPostgres()
    const sqlitePath = nextPath()
    const handle = await openDatabase({ dialect: 'sqlite', path: sqlitePath })
    await handle.close()
    expect((await importSqliteIntoPostgres({ db, tables: postgresSchema, sqlitePath, enabled: true })).status).toBe('empty-source')
    expect((await importSqliteIntoPostgres({ db, tables: postgresSchema, sqlitePath, enabled: false })).status).toBe('empty-source')
  })

  it('fails startup on a broken file only when the import was requested', async () => {
    const db = await createPostgres()
    const sqlitePath = nextPath()
    writeFileSync(sqlitePath, 'this is not a sqlite database')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(importExistingSqlite(db, postgresSchema, { NUXT_DATABASE_PATH: sqlitePath, NUXT_DATABASE_IMPORT_SQLITE: 'true' }))
      .rejects.toThrow(/POE2_DATABASE_IMPORT_SQLITE=false/)
    await expect(importExistingSqlite(db, postgresSchema, { NUXT_DATABASE_PATH: sqlitePath })).resolves.toBeUndefined()
    await expect(importExistingSqlite(db, postgresSchema, { NUXT_DATABASE_PATH: sqlitePath, NUXT_DATABASE_IMPORT_SQLITE: 'off' })).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('could not inspect existing SQLite database'), expect.anything())
  })

  it('logs a hint when PostgreSQL is empty and SQLite history exists', async () => {
    const db = await createPostgres()
    const sqlitePath = await createCurrentSqlite()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await importExistingSqlite(db, postgresSchema, { NUXT_DATABASE_PATH: sqlitePath, NUXT_DATABASE_IMPORT_SQLITE: 'false' })
    expect(warn).not.toHaveBeenCalled()
    await importExistingSqlite(db, postgresSchema, { NUXT_DATABASE_PATH: sqlitePath })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Set POE2_DATABASE_IMPORT_SQLITE=true'))

    await importExistingSqlite(db, postgresSchema, { NUXT_DATABASE_PATH: sqlitePath, NUXT_DATABASE_IMPORT_SQLITE: 'yes' })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('imported 2 snapshot(s) and 1 tracked item quote(s)'))
    expect(await db.select().from(postgresSchema.snapshots)).toHaveLength(2)
  })
})
