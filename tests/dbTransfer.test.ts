import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const tempDirs: string[] = []
const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-db-transfer-'))
  tempDirs.push(dir)
  return dir
}

function runScript(script: string, args: string[]) {
  return spawnSync(process.execPath, [join(repoRoot, 'scripts', script), ...args], {
    cwd: repoRoot,
    encoding: 'utf8'
  })
}

function createLegacyDb(path: string) {
  const db = new DatabaseSync(path)
  db.exec(`
    CREATE TABLE snapshots (
      league text NOT NULL,
      type text NOT NULL,
      t integer NOT NULL,
      rates text NOT NULL,
      CONSTRAINT snapshots_pk PRIMARY KEY(league, type, t)
    );
    CREATE TABLE tracked_base_quotes (
      league text NOT NULL,
      profile_id text NOT NULL,
      updated_at integer NOT NULL,
      price real NOT NULL,
      listing_count integer,
      sample_count integer,
      total_matches integer,
      CONSTRAINT tracked_base_quotes_pk PRIMARY KEY(league, profile_id)
    );
    CREATE TABLE __drizzle_migrations (
      id INTEGER PRIMARY KEY,
      hash text NOT NULL,
      created_at numeric,
      name text,
      applied_at TEXT
    );
  `)
  const insertSnapshot = db.prepare('INSERT INTO snapshots (league, type, t, rates) VALUES (?, ?, ?, ?)')
  insertSnapshot.run('Standard', 'Currency', 1000, JSON.stringify({ divine: 1, chaos: 0.03 }))
  insertSnapshot.run('Standard', 'TrackedBases', 1000, JSON.stringify({ divine: 1 }))
  const insertQuote = db.prepare(`
    INSERT INTO tracked_base_quotes (league, profile_id, updated_at, price, listing_count, sample_count, total_matches)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  insertQuote.run('Standard', 'heavy-belt', 1234, 0.5, 10, 4, 12)
  db.prepare(`INSERT INTO __drizzle_migrations (hash, created_at, name) VALUES ('old', 1, 'old-migration')`).run()
  db.close()
}

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

describe('database export/import scripts', () => {
  it('exports legacy tables and imports data into a fresh baseline database', () => {
    const dir = makeTempDir()
    const oldDbPath = join(dir, 'old.sqlite')
    const exportPath = join(dir, 'export.json')
    const newDbPath = join(dir, 'new.sqlite')
    createLegacyDb(oldDbPath)

    const exported = runScript('db-export.mjs', ['--db', oldDbPath, '--out', exportPath])
    expect(exported.status, exported.stderr).toBe(0)
    expect(exported.stderr).toContain('Skipped 1 obsolete legacy snapshot row')

    const data = JSON.parse(readFileSync(exportPath, 'utf8')) as {
      format: string
      version: number
      snapshots: Array<{ league: string, type: string, t: number, rates: Record<string, number>, volumes: null }>
      trackedItemQuotes: Array<{ league: string, profileId: string, price: number }>
    }
    expect(data.format).toBe('poe2-currency-dash-db-export')
    expect(data.version).toBe(1)
    expect(data.snapshots).toEqual([
      { league: 'Standard', type: 'Currency', t: 1000, rates: { divine: 1, chaos: 0.03 }, volumes: null }
    ])
    expect(data.trackedItemQuotes).toEqual([
      {
        league: 'Standard',
        profileId: 'heavy-belt',
        updatedAt: 1234,
        price: 0.5,
        listingCount: 10,
        sampleCount: 4,
        totalMatches: 12
      }
    ])

    const imported = runScript('db-import.mjs', ['--in', exportPath, '--db', newDbPath])
    expect(imported.status, imported.stderr).toBe(0)

    const newDb = new DatabaseSync(newDbPath, { readOnly: true })
    try {
      const snapshotCount = newDb.prepare('SELECT COUNT(*) AS count FROM snapshots').get() as { count: number }
      const quote = newDb.prepare('SELECT * FROM tracked_item_quotes').get() as {
        league: string
        profile_id: string
        price: number
      }
      const migrations = newDb.prepare('SELECT name FROM __drizzle_migrations ORDER BY id').all() as Array<{ name: string }>
      expect(Number(snapshotCount.count)).toBe(1)
      expect(quote.league).toBe('Standard')
      expect(quote.profile_id).toBe('heavy-belt')
      expect(quote.price).toBe(0.5)
      expect(migrations.length).toBeGreaterThan(0)
      expect(migrations.at(-1)?.name).toMatch(/^\d+_/)
    } finally {
      newDb.close()
    }

    const importedAgain = runScript('db-import.mjs', ['--in', exportPath, '--db', newDbPath])
    expect(importedAgain.status, importedAgain.stderr).toBe(0)
    const reimportedDb = new DatabaseSync(newDbPath, { readOnly: true })
    try {
      const snapshotCount = reimportedDb.prepare('SELECT COUNT(*) AS count FROM snapshots').get() as { count: number }
      expect(Number(snapshotCount.count)).toBe(1)
    } finally {
      reimportedDb.close()
    }
  })

  it('keeps calculated snapshots marked and never replaces provider snapshots with them', () => {
    const dir = makeTempDir()
    const firstPath = join(dir, 'first.json')
    const secondPath = join(dir, 'second.json')
    const exportPath = join(dir, 'export.json')
    const dbPath = join(dir, 'new.sqlite')
    const snapshot = (t: number, chaos: number, source?: string) => ({ league: 'Standard', type: 'Currency', t, rates: { divine: 1, chaos }, volumes: null, ...(source ? { source } : {}) })
    const write = (path: string, snapshots: unknown[]) => writeFileSync(path, JSON.stringify({ format: 'poe2-currency-dash-db-export', version: 1, snapshots, trackedItemQuotes: [] }))
    write(firstPath, [snapshot(1000, 0.01), snapshot(2000, 0.02, 'ggg'), snapshot(3000, 0.03, 'ggg')])
    write(secondPath, [snapshot(1000, 0.09, 'ggg'), snapshot(2000, 0.04)])
    for (const path of [firstPath, secondPath]) {
      const imported = runScript('db-import.mjs', ['--in', path, '--db', dbPath])
      expect(imported.status, imported.stderr).toBe(0)
    }
    expect(runScript('db-export.mjs', ['--db', dbPath, '--out', exportPath]).status).toBe(0)
    expect((JSON.parse(readFileSync(exportPath, 'utf8')) as { snapshots: unknown[] }).snapshots).toEqual([
      snapshot(1000, 0.01),
      snapshot(2000, 0.04),
      snapshot(3000, 0.03, 'ggg')
    ])
  })

  it('refuses to import directly into a database with old migration history', () => {
    const dir = makeTempDir()
    const oldDbPath = join(dir, 'old.sqlite')
    const exportPath = join(dir, 'export.json')
    createLegacyDb(oldDbPath)
    expect(runScript('db-export.mjs', ['--db', oldDbPath, '--out', exportPath]).status).toBe(0)

    const imported = runScript('db-import.mjs', ['--in', exportPath, '--db', oldDbPath])
    expect(imported.status).toBe(1)
    expect(imported.stderr).toContain('old or incompatible migration history')
  })
})
