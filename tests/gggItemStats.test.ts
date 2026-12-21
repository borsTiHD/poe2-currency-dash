import { beforeEach, describe, expect, it } from 'vitest'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

useTempDatabase('ggg-item-stats')
installNitroGlobals({
  snapshot: { leagues: 'Rise', types: 'Currency', intervalMinutes: 60, retentionDays: 125 },
  trade: { enabled: false },
  gggExchange: { enabled: true, pairs: 'reference', backfill: true, maxHoursPerRun: 24, requestTimeoutMs: 60000, availabilityDelayMinutes: 5 },
  public: { appVersion: '1.2.3' }
})

const { collectGggItemStats, gggItemStatsOf } = await import('~~/server/utils/gggItemStats')
const { ensureGggItemIndexes, storeGggExchangeHour } = await import('~~/server/utils/gggExchangeStore')
const { readGggItemCoverage, resetGggItemCoverageForTests } = await import('~~/server/utils/gggItemCoverage')
const { readGggItemExchange, resetGggItemExchangeCacheForTests } = await import('~~/server/utils/gggItemExchange')
const { readGggLeagueVolumes, resetGggVolumesCacheForTests } = await import('~~/server/utils/gggVolumes')
const { resetGggItemLookupForTests } = await import('~~/server/utils/gggItemLookup')
const { upsertItemCatalog } = await import('~~/server/utils/itemCatalog')
const { useDb } = await import('~~/server/utils/db')
const { GGG_REFERENCE_ITEM_IDS } = await import('~~/shared/utils/gggItems')

const HOUR_MS = 3_600_000
const LATEST = Date.UTC(2026, 11, 20, 12)
const NOW = LATEST + 1.5 * HOUR_MS
const ANNUL = 'Metadata/Items/Currency/CurrencyRemoveMod'
const REGAL = 'Metadata/Items/Currency/CurrencyUpgradeMagicToRare'
const NEW_ITEM = 'Metadata/Items/Currency/AddedByTheNextPatch'
const { divine: DIVINE, chaos: CHAOS } = GGG_REFERENCE_ITEM_IDS

const ITEM = 1
const REF = 10
const REF2 = 11
const OTHER = 20
const REFS = new Set([REF, REF2])

function row(a: number, b: number, volA: number, volB: number, stockA = 0, stockB = 0): number[] {
  return [a, b, volA, volB, 1, 1, 1, 1, stockA, stockB, stockA * 2, stockB * 2]
}

describe('collectGggItemStats', () => {
  it('sums the hourly stock lows over the main currencies and takes the median', () => {
    const stats = collectGggItemStats([
      [row(ITEM, REF, 1, 2, 100, 7), row(REF2, ITEM, 3, 1, 9, 20), row(ITEM, OTHER, 5, 5, 9999, 1)],
      [row(ITEM, REF, 1, 2, 50)],
      [row(ITEM, REF, 1, 2, 80)]
    ], REFS)
    expect(stats.get(ITEM)).toMatchObject({ stock: 80, tradedHours: 3 })
    expect(stats.has(OTHER)).toBe(false)
    expect(stats.has(REF)).toBe(false)
  })

  it('counts order book hours without trades for the stock only', () => {
    expect(gggItemStatsOf([[row(ITEM, REF, 0, 0, 40)], [row(ITEM, REF, 1, 2, 60)]], REFS, ITEM)).toEqual({ stock: 50, tradedHours: 1, swing: null })
  })

  it('measures the typical distance from the median rate and shrugs off a single outlier', () => {
    const rates = [10, 10, 11, 9, 10, 11, 9, 500]
    const stats = gggItemStatsOf(rates.map(rate => [row(ITEM, REF, 1, rate)]), REFS, ITEM)
    expect(stats.swing).toBeCloseTo(10)
    expect(gggItemStatsOf(rates.slice(0, 5).map(rate => [row(ITEM, REF, 1, rate)]), REFS, ITEM).swing).toBeNull()
  })

  it('never mixes rates against different main currencies', () => {
    const hours = Array.from({ length: 6 }, () => [row(ITEM, REF, 1, 2), row(ITEM, REF2, 1, 300)])
    expect(gggItemStatsOf(hours, REFS, ITEM).swing).toBe(0)
  })

  it('reports no data for items that never appear', () => {
    expect(gggItemStatsOf([[row(ITEM, REF, 1, 2, 5)]], REFS, OTHER)).toEqual({ stock: null, tradedHours: 0, swing: null })
  })
})

describe('stored hours', () => {
  beforeEach(async () => {
    resetGggItemCoverageForTests()
    resetGggItemExchangeCacheForTests()
    resetGggVolumesCacheForTests()
    resetGggItemLookupForTests()
    const { db, tables } = await useDb()
    await db.delete(tables.gggExchangeHours)
    await db.delete(tables.gggExchangeItems)
    await db.delete(tables.itemCatalog)
    const index = await ensureGggItemIndexes([ANNUL, REGAL, NEW_ITEM, DIVINE, CHAOS])
    const at = (id: string) => index.get(id)!
    for (let back = 0; back < 8; back++) {
      await storeGggExchangeHour('Rise', LATEST - back * HOUR_MS, [
        row(at(ANNUL), at(DIVINE), 10, 2, 30, 4),
        row(at(REGAL), at(CHAOS), 10, 2, 5, 4),
        row(at(NEW_ITEM), at(DIVINE), 1, 1, 1, 1)
      ])
    }
    await upsertItemCatalog('Rise', 'Currency', [{ id: 'annul', name: 'Orb of Annulment' }, { id: 'divine', name: 'Divine Orb' }, { id: 'chaos', name: 'Chaos Orb' }])
  })

  it('adds the stats to the league volumes and to the item view for every range', async () => {
    const volumes = await readGggLeagueVolumes('Rise', NOW)
    expect(volumes.coveredHours).toBe(8)
    expect(volumes.stats['Currency:annul']).toEqual({ stock: 30, tradedHours: 8, swing: 0 })
    for (const range of ['24h', '30d'] as const) {
      expect((await readGggItemExchange('Rise', 'Currency', 'annul', range, NOW)).recent).toEqual({ stock: 30, tradedHours: 8, swing: 0, coveredHours: 8 })
    }
  })

  it('separates items missing in the item table from items without a price line', async () => {
    expect(await readGggItemCoverage('Rise', NOW)).toEqual({
      league: 'Rise',
      latestHour: LATEST,
      hours: 24,
      traded: 5,
      matched: 3,
      unknownCount: 1,
      unknown: [NEW_ITEM],
      withoutLineCount: 1,
      withoutLine: ['Regal Orb']
    })
    expect(await readGggItemCoverage('Other', NOW)).toBeNull()
  })
})
