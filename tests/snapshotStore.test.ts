import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { SNAPSHOT_DAY_MS } from '~~/shared/types/constants'
import {
  appendSnapshot,
  extractSeriesPoints,
  extractVolumePoints,
  hasSnapshotsForLeague,
  readLatestSnapshot,
  readNewestSnapshotLeagues,
  readSnapshotMeta,
  readSnapshots,
  readSnapshotsInBlocks,
  recordSnapshotFromOverview
} from '~~/server/utils/snapshotStore'

const tempDir = mkdtempSync(join(tmpdir(), 'poe2-snapshot-store-'))
const originalDbPath = process.env.NUXT_DATABASE_PATH
let runtimeSnapshot = { intervalMinutes: 60, retentionDays: 125 }

function installRuntime() {
  const runtime = {
    exchangeProvider: 'poe.ninja',
    snapshot: runtimeSnapshot
  }
  ;(globalThis as unknown as { useRuntimeConfig: () => unknown }).useRuntimeConfig = () => runtime
}

beforeAll(() => {
  process.env.NUXT_DATABASE_PATH = join(tempDir, 'snapshots.sqlite')
  installRuntime()
})

afterEach(() => {
  runtimeSnapshot = { intervalMinutes: 60, retentionDays: 125 }
  installRuntime()
})

afterAll(() => {
  if (originalDbPath === undefined) delete process.env.NUXT_DATABASE_PATH
  else process.env.NUXT_DATABASE_PATH = originalDbPath
  rmSync(tempDir, { recursive: true, force: true })
})

describe('snapshot store', () => {
  it('names the leagues with the newest snapshots', async () => {
    expect(await readNewestSnapshotLeagues()).toEqual([])
    const base = Math.floor(Date.now() / 3600000) * 3600000 - 48 * 3600000
    const store = (league: string, t: number) => appendSnapshot({ t, league, type: 'Currency', rates: { divine: 1 } })
    await store('Newest-Old', base - 3600000)
    await store('Newest-A', base)
    await store('Newest-B', base)
    expect((await readNewestSnapshotLeagues()).sort()).toEqual(['Newest-A', 'Newest-B'])
  })

  it('dedupes by bucket, upserts rates and preserves volumes on later upserts', async () => {
    const league = 'Test-Upsert'
    const base = Math.floor(Date.now() / 3600000) * 3600000
    await appendSnapshot({
      t: base + 10 * 60 * 1000,
      league,
      type: 'Currency',
      rates: { divine: 1, coin: 2 },
      volumes: { coin: 100 }
    })
    await appendSnapshot({
      t: base + 40 * 60 * 1000,
      league,
      type: 'Currency',
      rates: { divine: 1, coin: 3 }
    })
    const rows = await readSnapshots(league, 'Currency')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual({
      t: base,
      league,
      type: 'Currency',
      rates: { divine: 1, coin: 3 },
      volumes: { coin: 100 }
    })
  })

  it.each([1, 2, 3, 4, 100])('reads the same snapshots in blocks of %i values', async (blockValues) => {
    const league = `Test-Blocks-${blockValues}`
    const base = Math.floor(Date.now() / 3600000) * 3600000 - 10 * 3600000
    for (let i = 0; i < 4; i++) await appendSnapshot({ t: base + i * 3600000, league, type: 'Currency', rates: { divine: 1, chaos: i + 1 } })
    for (const since of [undefined, base + 3600000, base + 5 * 3600000]) {
      expect(await readSnapshotsInBlocks(league, 'Currency', since, ['chaos'], blockValues)).toEqual(await readSnapshots(league, 'Currency', since, ['chaos']))
    }
  })

  it('reads latest snapshot, metadata and since filters', async () => {
    const league = 'Test-Meta'
    const base = Math.floor(Date.now() / 3600000) * 3600000 - 2 * 3600000
    await appendSnapshot({ t: base - 3600000, league, type: 'Currency', rates: { divine: 1, x: 1 } })
    await appendSnapshot({ t: base, league, type: 'Currency', rates: { divine: 1, x: 2 } })
    const meta = await readSnapshotMeta(league, 'Currency')
    expect(meta.count).toBe(2)
    expect(meta.availableFrom).toBe(base - 3600000)
    expect(meta.availableTo).toBe(base)
    const latest = await readLatestSnapshot(league, 'Currency')
    expect(latest?.t).toBe(base)
    expect(latest?.rates.x).toBe(2)
    const sinceRows = await readSnapshots(league, 'Currency', base)
    expect(sinceRows.map(r => r.t)).toEqual([base])
    expect(await readLatestSnapshot('Unknown-League', 'Currency')).toBeUndefined()
  })

  it('filters rates and volumes to the requested ids in SQL', async () => {
    const league = 'Test-Id-Filter'
    const base = Math.floor(Date.now() / 3600000) * 3600000 - 3600000
    await appendSnapshot({
      t: base - 3600000,
      league,
      type: 'Currency',
      rates: { 'divine': 1, 'coin': 2, 'other': 3, 'quote"d': 4 }
    })
    await appendSnapshot({
      t: base,
      league,
      type: 'Currency',
      rates: { divine: 1, coin: 5, other: 6 },
      volumes: { coin: 10, other: 20 }
    })
    const rows = await readSnapshots(league, 'Currency', undefined, ['coin', 'divine', 'coin', 'quote"d', 'missing'])
    expect(rows).toEqual([
      { t: base - 3600000, league, type: 'Currency', rates: { 'divine': 1, 'coin': 2, 'quote"d': 4 } },
      { t: base, league, type: 'Currency', rates: { divine: 1, coin: 5 }, volumes: { coin: 10 } }
    ])
    const sinceRows = await readSnapshots(league, 'Currency', base, ['other'])
    expect(sinceRows).toEqual([
      { t: base, league, type: 'Currency', rates: { other: 6 }, volumes: { other: 20 } }
    ])
    const singleRows = await readSnapshots(league, 'Currency', undefined, ['coin'])
    expect(singleRows.map(r => r.rates)).toEqual([{ coin: 2 }, { coin: 5 }])
    expect(singleRows.map(r => r.volumes)).toEqual([undefined, { coin: 10 }])
    expect((await readSnapshots(league, 'Currency', undefined, ['coin'], { until: base - 1 })).map(r => r.t)).toEqual([base - 3600000])
    expect((await readSnapshots(league, 'Currency', undefined, ['coin'], { limit: 1 })).map(r => r.rates)).toEqual([{ coin: 2 }])
    expect((await readSnapshots(league, 'Currency', base, undefined, { limit: 1 })).map(r => r.t)).toEqual([base])
    await appendSnapshot({ t: base + 3600000, league, type: 'Currency', rates: { 'back\\s': 7, 'a.b': 8 } })
    const special = await readSnapshots(league, 'Currency', base + 3600000, ['back\\s', 'a.b'])
    expect(special[0]?.rates).toEqual({ 'back\\s': 7, 'a.b': 8 })
    expect(await hasSnapshotsForLeague(league)).toBe(true)
    expect(await hasSnapshotsForLeague('Never-Seen-League')).toBe(false)
  })

  it('reads some ids of large snapshots, with and without volumes', async () => {
    const league = 'large-snapshots'
    const base = Math.floor(Date.now() / 3600000) * 3600000 - 3600000
    const values = Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`some-unique-item-${index}`, index + 0.5]))
    await appendSnapshot({ t: base, league, type: 'UniqueArmours', rates: values, volumes: values })
    await appendSnapshot({ t: base + 3600000, league, type: 'UniqueArmours', rates: values })

    const ids = Object.keys(values).slice(300, 400)
    const expected = Object.fromEntries(ids.map(id => [id, values[id]]))
    const rows = await readSnapshots(league, 'UniqueArmours', undefined, [...ids, 'missing'])
    expect(rows.map(row => row.rates)).toEqual([expected, expected])
    expect(rows.map(row => row.volumes)).toEqual([expected, undefined])
  })

  it('records primary values, typical currency references and volume from lines', async () => {
    const league = 'Test-Overview'
    await recordSnapshotFromOverview(
      league,
      'Abyss',
      [{ id: 'bone', primaryValue: 0.5, volumePrimaryValue: 42 }],
      'divine',
      { exalted: 200, chaos: 25 }
    )
    const latest = await readLatestSnapshot(league, 'Abyss')
    expect(latest?.rates.bone).toBe(0.5)
    expect(latest?.rates.divine).toBe(1)
    expect(latest?.rates.exalted).toBeCloseTo(1 / 200)
    expect(latest?.rates.chaos).toBeCloseTo(1 / 25)
    expect(latest?.volumes?.bone).toBe(42)
  })

  it('extracts cross-rate price points and volume points separately', () => {
    const snapshots = [
      {
        t: 1,
        league: 'L',
        type: 'Currency' as const,
        rates: { coin: 2, target: 4 },
        volumes: { coin: 10 }
      },
      {
        t: 2,
        league: 'L',
        type: 'Currency' as const,
        rates: { coin: 2, target: 2 }
      }
    ]
    expect(extractSeriesPoints(snapshots, 'coin', 'target')).toEqual([
      { t: 1, v: 0.5 },
      { t: 2, v: 1 }
    ])
    expect(extractVolumePoints(snapshots, 'coin')).toEqual([{ t: 1, v: 10 }])
    expect(extractVolumePoints(snapshots, 'missing')).toEqual([])
  })

  it('prunes rows older than the configured retention window on write', async () => {
    const league = 'Test-Retention'
    const now = Math.floor(Date.now() / 3600000) * 3600000
    runtimeSnapshot = { intervalMinutes: 60, retentionDays: 125 }
    installRuntime()
    await appendSnapshot({
      t: now - 3 * SNAPSHOT_DAY_MS,
      league,
      type: 'Currency',
      rates: { divine: 1, coin: 1 }
    })
    expect(await readSnapshots(league, 'Currency')).toHaveLength(1)

    runtimeSnapshot = { intervalMinutes: 60, retentionDays: 1 }
    installRuntime()
    await appendSnapshot({
      t: now,
      league,
      type: 'Currency',
      rates: { divine: 1, coin: 2 }
    })
    const rows = await readSnapshots(league, 'Currency')
    expect(rows).toHaveLength(1)
    expect(rows[0]?.t).toBe(now)
  })
})
