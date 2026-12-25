import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { asc, eq } from 'drizzle-orm'
import type { HistoryApiResponse } from '~~/shared/types/poe'
import { GGG_REFERENCE_ITEM_IDS } from '~~/shared/utils/gggItems'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const tempDb = useTempDatabase('snapshot-gap-fill')
const runtime = {
  exchangeProvider: 'poe.ninja',
  snapshot: { leagues: 'Rise', types: 'Currency,Runes,UniqueWeapons', intervalMinutes: 60, retentionDays: 125 },
  trade: { enabled: false },
  gggExchange: { enabled: true, fillSnapshots: true as boolean | string, prices: false }
}
let query: Record<string, string> = {}
installNitroGlobals(runtime, () => query)

const { appendSnapshot, onSnapshotStored, readSnapshotMeta } = await import('~~/server/utils/snapshotStore')
const { ensureGggItemIndexes, storeGggExchangeHour } = await import('~~/server/utils/gggExchangeStore')
const { resetGggItemLookupForTests } = await import('~~/server/utils/gggItemLookup')
const { upsertItemCatalog } = await import('~~/server/utils/itemCatalog')
const { countCalculatedSnapshots, fillSnapshotGaps, resetSnapshotGapFillForTests, resolveGapFillState } = await import('~~/server/utils/snapshotGapFill')
const { historyRateLimiter } = await import('~~/server/utils/rateLimit')
const { useDb } = await import('~~/server/utils/db')
const history = (await import('~~/server/api/history.get')).default as unknown as (event: unknown) => Promise<HistoryApiResponse>

const HOUR_MS = 3_600_000
const START = Date.UTC(2026, 11, 18)
const NOW = START + 12 * HOUR_MS + 6 * 60_000
const ANNUL = 'Metadata/Items/Currency/CurrencyRemoveMod'

function row(a: number, b: number, volA: number, volB: number): number[] {
  return [a, b, volA, volB, 1, 1, 1, 1, 0, 0, 0, 0]
}

async function readRows(type = 'Currency') {
  const { db, tables } = await useDb()
  const rows = await db
    .select({ t: tables.snapshots.t, source: tables.snapshots.source })
    .from(tables.snapshots)
    .where(eq(tables.snapshots.type, type))
    .orderBy(asc(tables.snapshots.t))
  return rows.map(entry => [(Number(entry.t) - START) / HOUR_MS, entry.source])
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  runtime.exchangeProvider = 'poe.ninja'
  runtime.gggExchange.enabled = true
  runtime.gggExchange.fillSnapshots = true
  runtime.gggExchange.prices = false
  runtime.snapshot.intervalMinutes = 60
  historyRateLimiter.reset()
  resetSnapshotGapFillForTests()
  resetGggItemLookupForTests()
  const { db, tables } = await useDb()
  await db.delete(tables.snapshots)
  await db.delete(tables.gggExchangeHours)
  await db.delete(tables.itemCatalog)
  const index = await ensureGggItemIndexes([ANNUL, ...Object.values(GGG_REFERENCE_ITEM_IDS)])
  const annul = index.get(ANNUL)!
  const divine = index.get(GGG_REFERENCE_ITEM_IDS.divine)!
  const exalted = index.get(GGG_REFERENCE_ITEM_IDS.exalted)!
  const chaos = index.get(GGG_REFERENCE_ITEM_IDS.chaos)!
  for (let hour = 0; hour < 12; hour++) {
    await storeGggExchangeHour('Rise', START + hour * HOUR_MS, [
      row(divine, exalted, 10, 3000),
      row(divine, chaos, 10, 250),
      row(annul, chaos, 10, hour < 6 ? 100 : 200)
    ])
  }
  await upsertItemCatalog('Rise', 'Currency', [
    { id: 'annul', name: 'Orb of Annulment' },
    { id: 'divine', name: 'Divine Orb' },
    { id: 'chaos', name: 'Chaos Orb' }
  ])
  await upsertItemCatalog('Rise', 'UniqueWeapons', [{ id: 'blade', name: 'Orb of Annulment' }])
})

afterAll(() => {
  vi.useRealTimers()
  tempDb.cleanup()
})

describe('fillSnapshotGaps', () => {
  it('fills completed buckets without a snapshot and keeps the provider ones', async () => {
    await appendSnapshot({ t: START + 9 * HOUR_MS, league: 'Rise', type: 'Currency', rates: { divine: 1, annul: 0.7 } })
    const listener = vi.fn()
    const unsubscribe = onSnapshotStored(listener)
    expect(await fillSnapshotGaps(NOW)).toBe(4)
    unsubscribe()

    expect(await readRows()).toEqual([[7, 'ggg'], [8, 'ggg'], [9, null], [10, 'ggg'], [11, 'ggg']])
    expect(await readRows('UniqueWeapons')).toEqual([])
    expect(listener).not.toHaveBeenCalled()
    expect(await fillSnapshotGaps(NOW)).toBe(0)
    expect(await readSnapshotMeta('Rise', 'Currency')).toMatchObject({ count: 5, calculated: 4 })
  })

  it('calculates prices over six hours ending an hour before the snapshot and marks them in the history', async () => {
    await appendSnapshot({ t: START + 9 * HOUR_MS, league: 'Rise', type: 'Currency', rates: { divine: 1, annul: 0.7 } })
    query = { league: 'Rise', type: 'Currency', target: 'divine', ids: 'annul', resolution: '60' }
    expect((await history({})).points.annul).toHaveLength(1)
    await fillSnapshotGaps(NOW)
    const response = await history({})
    expect(response).toMatchObject({ snapshotCount: 5, calculatedCount: 4 })
    expect(response.points.annul).toEqual([
      { t: START + 7 * HOUR_MS, v: 0.4, g: 1 },
      { t: START + 8 * HOUR_MS, v: 0.4667, g: 1 },
      { t: START + 9 * HOUR_MS, v: 0.7 },
      { t: START + 10 * HOUR_MS, v: 0.6, g: 1 },
      { t: START + 11 * HOUR_MS, v: 0.6667, g: 1 }
    ])
    expect(response.volumes.annul?.[0]).toEqual({ t: START + 7 * HOUR_MS, v: 4 })

    query = { ...query, resolution: '240' }
    expect((await history({})).points.annul?.[1]).toMatchObject({ t: START + 8 * HOUR_MS, n: 4, g: 3 })
  })

  it('uses the window of its own prices while the current prices come from the exchange hours', async () => {
    runtime.gggExchange.prices = true
    query = { league: 'Rise', type: 'Currency', target: 'divine', ids: 'annul', resolution: '60' }
    await fillSnapshotGaps(NOW)
    expect((await history({})).points.annul).toEqual([6, 7, 8, 9, 10, 11].map((hour, index) => ({
      t: START + hour * HOUR_MS,
      v: [0.4, 0.4667, 0.5333, 0.6, 0.6667, 0.7333][index],
      g: 1
    })))
  })

  it('adds the typical currencies to other categories and skips categories without exchange items', async () => {
    await upsertItemCatalog('Rise', 'Runes', [{ id: 'my-rune', name: 'Orb of Annulment' }])
    resetGggItemLookupForTests()
    await fillSnapshotGaps(NOW)
    const { db, tables } = await useDb()
    expect(await readRows('Runes')).toHaveLength(5)
    query = { league: 'Rise', type: 'Runes', target: 'exalted', ids: 'my-rune' }
    expect((await history({})).points['my-rune']?.[0]?.v).toBeCloseTo(120, 0)
    await db.delete(tables.itemCatalog)
  })

  it('counts any snapshot inside a bucket and follows longer snapshot intervals', async () => {
    runtime.snapshot.intervalMinutes = 30
    await appendSnapshot({ t: START + 8.5 * HOUR_MS, league: 'Rise', type: 'Currency', rates: { divine: 1, annul: 0.7 } })
    await fillSnapshotGaps(NOW)
    expect((await readRows()).map(([hour]) => hour)).toEqual([7, 8.5, 9, 10, 11])

    const { db, tables } = await useDb()
    await db.delete(tables.snapshots)
    runtime.snapshot.intervalMinutes = 120
    await fillSnapshotGaps(NOW)
    expect((await readRows()).map(([hour]) => hour)).toEqual([8, 10])
  })

  it('does nothing for other providers or without exchange recording', async () => {
    runtime.exchangeProvider = 'poe2scout'
    expect(resolveGapFillState()).toBe('provider')
    expect(await fillSnapshotGaps(NOW)).toBe(0)
    runtime.exchangeProvider = 'poe.ninja'
    runtime.gggExchange.enabled = false
    expect(resolveGapFillState()).toBe('off')
    expect(await fillSnapshotGaps(NOW)).toBe(0)
  })

  it('removes only the calculated snapshots when switched off', async () => {
    await appendSnapshot({ t: START + 9 * HOUR_MS, league: 'Rise', type: 'Currency', rates: { divine: 1, annul: 0.7 } })
    await fillSnapshotGaps(NOW)
    expect(await countCalculatedSnapshots()).toBe(4)
    runtime.gggExchange.fillSnapshots = 'false'
    expect(resolveGapFillState()).toBe('off')
    expect(await fillSnapshotGaps(NOW)).toBe(0)
    expect(await readRows()).toEqual([[9, null]])
  })

  it('lets a provider snapshot replace a calculated one', async () => {
    await fillSnapshotGaps(NOW)
    await appendSnapshot({ t: START + 9 * HOUR_MS, league: 'Rise', type: 'Currency', rates: { divine: 1, annul: 0.7 } })
    expect(await readRows()).toContainEqual([9, null])
  })
})
