import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, describe, expect, it } from 'vitest'
import { databaseMigrationsFolder, useDb } from '~~/server/utils/db'
import { appendSnapshot, readFirstSnapshot, readLatestSnapshot, readSnapshots } from '~~/server/utils/snapshotStore'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const db = useTempDatabase('sqlite-jsonb')
installNitroGlobals({ snapshot: { intervalMinutes: 60, retentionDays: 125 } })
const HOUR = 3_600_000
const BASE = Math.floor(Date.now() / HOUR) * HOUR

afterAll(() => db.cleanup())

function raw<T>(fn: (sqlite: DatabaseSync) => T): T {
  const sqlite = new DatabaseSync(join(db.dir, 'snapshots.sqlite'))
  try {
    return fn(sqlite)
  } finally {
    sqlite.close()
  }
}

function jsonbMigration(): string[] {
  const folder = databaseMigrationsFolder('sqlite')
  const name = readdirSync(folder).find(entry => entry.endsWith('_snapshots_jsonb'))!
  return readFileSync(join(folder, name, 'migration.sql'), 'utf8').split('--> statement-breakpoint').map(part => part.trim()).filter(Boolean)
}

describe.skipIf(process.env.TEST_DATABASE === 'postgres')('SQLite JSONB snapshot storage', () => {
  it('stores rates and volumes as JSONB, also when a snapshot is updated', async () => {
    await appendSnapshot({ t: BASE, league: 'J', type: 'Currency', rates: { divine: 1, chaos: 0.01 }, volumes: { chaos: 5 } })
    await appendSnapshot({ t: BASE + 60_000, league: 'J', type: 'Currency', rates: { divine: 1, chaos: 0.02 } })
    const types = raw(sqlite => sqlite.prepare(`SELECT typeof(rates) AS rates, typeof(volumes) AS volumes FROM snapshots WHERE league = 'J'`).all())
    expect(types).toEqual([{ rates: 'blob', volumes: 'blob' }])
    expect(await readLatestSnapshot('J', 'Currency')).toMatchObject({ rates: { divine: 1, chaos: 0.02 }, volumes: { chaos: 5 } })
  })

  it('converts existing text rows, keeps invalid ones and reads mixed rows', async () => {
    await useDb()
    raw((sqlite) => {
      const insert = sqlite.prepare('INSERT INTO snapshots (league, type, t, rates, volumes) VALUES (?, ?, ?, ?, ?)')
      insert.run('M', 'Currency', BASE - 2 * HOUR, '{"divine":1,"chaos":0.5}', '{"chaos":3}')
      insert.run('M', 'Currency', BASE - HOUR, '{"divine":1,"chaos":0.6}', null)
      insert.run('Broken', 'Currency', BASE, 'not json', null)
      sqlite.exec(jsonbMigration()[0]!)
      sqlite.exec(jsonbMigration()[1]!)
    })
    const types = raw(sqlite => sqlite.prepare(`SELECT league, typeof(rates) AS rates, typeof(volumes) AS volumes FROM snapshots WHERE league IN ('M', 'Broken') ORDER BY t`).all())
    expect(types).toEqual([
      { league: 'M', rates: 'blob', volumes: 'blob' },
      { league: 'M', rates: 'blob', volumes: 'null' },
      { league: 'Broken', rates: 'text', volumes: 'null' }
    ])

    raw(sqlite => sqlite.prepare('INSERT INTO snapshots (league, type, t, rates) VALUES (?, ?, ?, ?)').run('M', 'Currency', BASE, '{"divine":1,"chaos":0.7}'))
    expect((await readSnapshots('M', 'Currency', undefined, ['chaos', 'divine'])).map(row => row.rates.chaos)).toEqual([0.5, 0.6, 0.7])
    expect((await readSnapshots('M', 'Currency')).map(row => row.rates.chaos)).toEqual([0.5, 0.6, 0.7])
    expect(await readFirstSnapshot('M', 'Currency')).toMatchObject({ rates: { chaos: 0.5 }, volumes: { chaos: 3 } })
  })
})
