import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { installNitroGlobals } from './helpers/nitro'
import { closeDb, openDatabase, setDatabaseFactory, useDb } from '~~/server/utils/db'
import { appendSnapshot, readSnapshotMeta, readSnapshots } from '~~/server/utils/snapshotStore'
import { enqueueSchedulerRetry, listSchedulerRetries } from '~~/server/utils/schedulerRetryQueue'
import { EXCHANGE_SNAPSHOT_TASK, readSchedulerDiagnostics, recordSchedulerRun } from '~~/server/utils/schedulerDiagnostics'
import { readTrackedItemQuote, upsertTrackedItemQuote } from '~~/server/utils/tradeItemQuotes'

const url = process.env.TEST_POSTGRES_URL?.trim()
const runIntegration = Boolean(url) && process.env.TEST_DATABASE !== 'postgres'
const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
const tempDir = mkdtempSync(join(tmpdir(), 'poe2-postgres-integration-'))
const originalEnv = {
  url: process.env.NUXT_DATABASE_URL,
  path: process.env.NUXT_DATABASE_PATH,
  importSqlite: process.env.NUXT_DATABASE_IMPORT_SQLITE
}

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) Reflect.deleteProperty(process.env, key)
  else process.env[key] = value
}

async function resetDatabase(connectionString: string) {
  const client = new pg.Client({ connectionString })
  await client.connect()
  try {
    await client.query('DROP SCHEMA IF EXISTS drizzle CASCADE')
    await client.query('DROP SCHEMA IF EXISTS public CASCADE')
    await client.query('CREATE SCHEMA public')
  } finally {
    await client.end()
  }
}

function runScript(script: string, args: string[]) {
  return spawnSync(process.execPath, [join(repoRoot, 'scripts', script), ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, NUXT_DATABASE_URL: '' }
  })
}

describe.skipIf(!runIntegration)('PostgreSQL integration (TEST_POSTGRES_URL, database is reset)', () => {
  const base = Math.floor(Date.UTC(2026, 0, 1) / 3600000) * 3600000

  beforeAll(async () => {
    await resetDatabase(url!)
    process.env.NUXT_DATABASE_URL = url
    process.env.NUXT_DATABASE_PATH = join(tempDir, 'absent.sqlite')
    Reflect.deleteProperty(process.env, 'NUXT_DATABASE_IMPORT_SQLITE')
    setDatabaseFactory(null)
    installNitroGlobals({ snapshot: { intervalMinutes: 60, retentionDays: 100000 } })
  })

  afterAll(async () => {
    await closeDb()
    restoreEnv('NUXT_DATABASE_URL', originalEnv.url)
    restoreEnv('NUXT_DATABASE_PATH', originalEnv.path)
    restoreEnv('NUXT_DATABASE_IMPORT_SQLITE', originalEnv.importSqlite)
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('migrates on first use and stores snapshots through the pg driver', async () => {
    expect((await useDb()).dialect).toBe('postgres')
    await appendSnapshot({ t: base, league: 'Standard', type: 'Currency', rates: { divine: 1 }, volumes: { divine: 10 } })
    await appendSnapshot({ t: base + 3600000, league: 'Standard', type: 'Currency', rates: { divine: 1, chaos: 0.03 } })
    await appendSnapshot({ t: base + 60000, league: 'Standard', type: 'Currency', rates: { divine: 1, chaos: 0.02 } })

    expect(await readSnapshotMeta('Standard', 'Currency')).toEqual({ count: 2, calculated: 0, availableFrom: base, availableTo: base + 3600000 })
    const rows = await readSnapshots('Standard', 'Currency', undefined, ['chaos', 'quote"d', 'a.b', 'missing'])
    expect(rows).toEqual([
      { t: base, league: 'Standard', type: 'Currency', rates: { chaos: 0.02 } },
      { t: base + 3600000, league: 'Standard', type: 'Currency', rates: { chaos: 0.03 } }
    ])
    const full = await readSnapshots('Standard', 'Currency')
    expect(full[0]).toMatchObject({ t: base, volumes: { divine: 10 } })

    await appendSnapshot({ t: base, league: 'Keys', type: 'Currency', rates: { 'divine': 1, 'quote"d': 0.5, 'a.b': 0.25, 'back\\s': 2 } })
    const keyed = await readSnapshots('Keys', 'Currency', undefined, ['quote"d', 'a.b', 'back\\s'])
    expect(keyed[0]?.rates).toEqual({ 'quote"d': 0.5, 'a.b': 0.25, 'back\\s': 2 })
  })

  it('upserts quotes, retries and scheduler diagnostics', async () => {
    await upsertTrackedItemQuote({ league: 'Standard', profileId: 'belt', updatedAt: base, price: 0.123456789, listingCount: 3 })
    await upsertTrackedItemQuote({ league: 'Standard', profileId: 'belt', updatedAt: base + 1, price: 0.5 })
    expect(await readTrackedItemQuote('Standard', 'belt')).toEqual({ league: 'Standard', profileId: 'belt', updatedAt: base + 1, price: 0.5 })

    const now = Date.now()
    const queued = await enqueueSchedulerRetry({ task: EXCHANGE_SNAPSHOT_TASK, league: 'Standard', queryKey: 'Currency', error: new Error('boom'), errorMessage: 'boom', expiresAt: now + 3600000, now })
    expect(queued.queued).toBe(true)
    expect(await listSchedulerRetries(EXCHANGE_SNAPSHOT_TASK, now)).toHaveLength(1)

    await recordSchedulerRun({
      task: EXCHANGE_SNAPSHOT_TASK,
      startedAt: now,
      finishedAt: now + 500,
      details: { results: [{ league: 'Standard', type: 'Currency', ok: true, points: 2, durationMs: 100 }] }
    })
    const diagnostics = await readSchedulerDiagnostics({ now: now + 500, intervalMinutes: { exchange: 60, trade: 120 } })
    expect(diagnostics.exchange).toMatchObject({ status: 'success', durationMs: 500 })
    expect(diagnostics.timeline.exchange[0]?.buckets.at(-1)).toMatchObject({ status: 'success', attempts: [{ ok: true, points: 2 }] })
  })

  it('exports from PostgreSQL and imports into SQLite and PostgreSQL', async () => {
    await closeDb()
    const exportPath = join(tempDir, 'export.json')
    const exported = runScript('db-export.mjs', ['--url', url!, '--out', exportPath])
    expect(exported.status, exported.stderr).toBe(0)
    const parsedUrl = new URL(url!)
    expect(exported.stdout).not.toContain(`${parsedUrl.username}:${parsedUrl.password}@`)

    const sqlitePath = join(tempDir, 'imported.sqlite')
    const toSqlite = runScript('db-import.mjs', ['--in', exportPath, '--db', sqlitePath])
    expect(toSqlite.status, toSqlite.stderr).toBe(0)
    const sqlite = new DatabaseSync(sqlitePath, { readOnly: true })
    try {
      expect(Number((sqlite.prepare('SELECT COUNT(*) AS count FROM snapshots').get() as { count: number }).count)).toBe(3)
      expect((sqlite.prepare('SELECT price FROM tracked_item_quotes').get() as { price: number }).price).toBe(0.5)
    } finally {
      sqlite.close()
    }

    const backToPostgres = runScript('db-import.mjs', ['--in', exportPath, '--url', url!])
    expect(backToPostgres.status, backToPostgres.stderr).toBe(0)
    expect(backToPostgres.stdout).toContain('Database now contains 3 snapshot(s) and 1 tracked item quote(s).')

    await resetDatabase(url!)
    const client = new pg.Client({ connectionString: url })
    await client.connect()
    try {
      await client.query('CREATE TABLE foreign_data (id integer)')
    } finally {
      await client.end()
    }
    const refused = runScript('db-import.mjs', ['--in', exportPath, '--url', url!])
    expect(refused.status).toBe(1)
    expect(refused.stderr).toContain('no recognized migration history')
  })

  it('keeps calculated snapshots marked and lets provider snapshots win', async () => {
    await closeDb()
    await resetDatabase(url!)
    const { db, tables } = await useDb()
    const row = (hour: number, chaos: number, source: 'ggg' | null) => ({ league: 'Standard', type: 'Currency', t: base + hour * 3600000, rates: { divine: 1, chaos }, source })
    await db.insert(tables.snapshots).values([row(0, 0.01, 'ggg'), row(1, 0.02, 'ggg'), row(2, 0.03, null)])
    await appendSnapshot({ t: base, league: 'Standard', type: 'Currency', rates: { divine: 1, chaos: 0.05 } })
    expect(await readSnapshotMeta('Standard', 'Currency')).toMatchObject({ count: 3, calculated: 1 })

    const exportPath = join(tempDir, 'calculated.json')
    await closeDb()
    expect(runScript('db-export.mjs', ['--url', url!, '--out', exportPath]).status).toBe(0)
    await resetDatabase(url!)
    const target = await useDb()
    await target.db.insert(target.tables.snapshots).values([row(0, 0.09, 'ggg'), row(1, 0.08, null)])
    await closeDb()
    const imported = runScript('db-import.mjs', ['--in', exportPath, '--url', url!])
    expect(imported.status, imported.stderr).toBe(0)
    const rows = await readSnapshots('Standard', 'Currency')
    expect(rows.map(entry => [entry.rates.chaos, entry.source ?? null])).toEqual([[0.05, null], [0.08, null], [0.03, null]])
  })

  it('imports an existing SQLite database on startup when requested', async () => {
    await closeDb()
    await resetDatabase(url!)
    const sqlitePath = join(tempDir, 'legacy.sqlite')
    const sqliteHandle = await openDatabase({ dialect: 'sqlite', path: sqlitePath })
    await sqliteHandle.db.insert(sqliteHandle.tables.snapshots).values([
      { league: 'Standard', type: 'Currency', t: base, rates: { divine: 1, chaos: 0.03 }, volumes: { divine: 5 } },
      { league: 'Standard', type: 'Currency', t: base + 3600000, rates: { divine: 1, chaos: 0.04 } }
    ])
    await sqliteHandle.close()

    process.env.NUXT_DATABASE_PATH = sqlitePath
    process.env.NUXT_DATABASE_IMPORT_SQLITE = 'true'
    expect(await readSnapshotMeta('Standard', 'Currency')).toEqual({ count: 2, calculated: 0, availableFrom: base, availableTo: base + 3600000 })
    expect((await readSnapshots('Standard', 'Currency', undefined, ['chaos']))[1]?.rates).toEqual({ chaos: 0.04 })

    await closeDb()
    await appendSnapshot({ t: base + 7200000, league: 'Standard', type: 'Currency', rates: { divine: 1 } })
    expect((await readSnapshotMeta('Standard', 'Currency')).count).toBe(3)
  })
})
