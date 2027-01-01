import { beforeEach, describe, expect, it } from 'vitest'
import { clearDatabase } from './helpers/database'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

useTempDatabase('ggg-item-exchange')
const runtime = {
  snapshot: { leagues: 'Rise', types: 'Currency', intervalMinutes: 60, retentionDays: 125 },
  trade: { enabled: false },
  gggExchange: { enabled: true, pairs: 'reference', backfill: true, maxHoursPerRun: 24, requestTimeoutMs: 60000, availabilityDelayMinutes: 5 },
  public: { appVersion: '1.2.3' }
}
installNitroGlobals(runtime)

const { gggPairSides, aggregateGggHours, itemHourTotals } = await import('~~/shared/utils/gggItemSeries')
const { ensureGggItemIndexes, storeGggExchangeHour } = await import('~~/server/utils/gggExchangeStore')
const { rollupGggDays, readGggDayCursor, readGggDayBytes, pruneGggItemDays } = await import('~~/server/utils/gggExchangeDays')
const { readGggItemExchange, resetGggItemExchangeCacheForTests } = await import('~~/server/utils/gggItemExchange')
const { resetGggItemLookupForTests, gggMetadataIdForLine } = await import('~~/server/utils/gggItemLookup')
const { upsertItemCatalog } = await import('~~/server/utils/itemCatalog')
const { readGggLeagueVolumes, resetGggVolumesCacheForTests, sumGggItemVolumes } = await import('~~/server/utils/gggVolumes')
const { useDb } = await import('~~/server/utils/db')
const { GGG_REFERENCE_ITEM_IDS } = await import('~~/shared/utils/gggItems')

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const DAY = Date.UTC(2026, 11, 18)
const LAST_HOUR = DAY + 2 * DAY_MS + 4 * HOUR_MS
const NOW = LAST_HOUR + HOUR_MS + 30 * 60_000
const ANNUL = 'Metadata/Items/Currency/CurrencyRemoveMod'
const { divine: DIVINE, chaos: CHAOS } = GGG_REFERENCE_ITEM_IDS

function row(a: number, b: number, volA: number, volB: number): number[] {
  return [a, b, volA, volB, 1, 1, 1, 1, 0, 0, 0, 0]
}

async function seed() {
  const index = await ensureGggItemIndexes([ANNUL, DIVINE, CHAOS])
  const annul = index.get(ANNUL)!
  const divine = index.get(DIVINE)!
  const chaos = index.get(CHAOS)!
  for (let hour = DAY; hour <= LAST_HOUR; hour += HOUR_MS) {
    const late = hour >= LAST_HOUR - 23 * HOUR_MS
    await storeGggExchangeHour('Rise', hour, [
      row(annul, divine, 10, late ? 3 : 2),
      row(annul, chaos, 4, 20),
      row(divine, chaos, 1, 25)
    ])
  }
  await upsertItemCatalog('Rise', 'Currency', [{ id: 'annul', name: 'Orb of Annulment', image: 'https://example.test/annul.webp' }])
}

beforeEach(async () => {
  resetGggItemExchangeCacheForTests()
  resetGggVolumesCacheForTests()
  resetGggItemLookupForTests()
  runtime.gggExchange.enabled = true
  await clearDatabase()
})

describe('GGG item series', () => {
  it('splits a pair row into both sides and skips pairs without trades', () => {
    const [a, b] = gggPairSides([1, 2, 10, 300, 1, 25, 1, 35, 0, 0, 0, 0])
    expect(a).toEqual({ self: 1, partner: 2, volSelf: 10, volPartner: 300, low: 25, high: 35 })
    expect(b).toMatchObject({ self: 2, partner: 1, volSelf: 300, volPartner: 10, low: 1 / 35, high: 1 / 25 })
    expect(gggPairSides([1, 2, 0, 300, 1, 25, 1, 35])).toEqual([])
  })

  it('folds hours into per partner totals with the hourly average rate as span', () => {
    const totals = aggregateGggHours([[[1, 2, 10, 20, 1, 1, 1, 1]], [[1, 2, 10, 40, 1, 1, 1, 1]]])
    expect(totals.get(1)?.get(2)).toEqual({ partner: 2, volSelf: 20, volPartner: 60, low: 2, high: 4, hours: 2 })
    expect(totals.get(2)?.get(1)).toMatchObject({ volSelf: 60, volPartner: 20, low: 0.25, high: 0.5 })
    expect(itemHourTotals([[1, 2, 10, 20, 1, 1, 1, 1], [3, 4, 1, 1, 1, 1, 1, 1]], 2)).toEqual([
      { partner: 1, volSelf: 20, volPartner: 10, low: 0.5, high: 0.5, hours: 1 }
    ])
  })

  it('maps provider lines to exchange items by id for typical currencies and by unique name otherwise', () => {
    expect(gggMetadataIdForLine({ id: 'divine' })).toBe(DIVINE)
    expect(gggMetadataIdForLine({ id: 'annul', name: 'Orb of Annulment' })).toBe(ANNUL)
    expect(gggMetadataIdForLine({ id: 'faded-crisis-fragment', name: 'Faded Crisis Fragment' })).toBe('Metadata/Items/Pinnacle/BurningMonolithKey2')
    expect(gggMetadataIdForLine({ id: 'unknown', name: 'Not an exchange item' })).toBeNull()
  })
})

describe('GGG item exchange', () => {
  it('rolls up completed UTC days once and keeps the partial day in the hour rows', async () => {
    await seed()
    expect(await rollupGggDays('Rise')).toBe(2)
    expect(await readGggDayCursor('Rise')).toBe(DAY + DAY_MS)
    expect(await rollupGggDays('Rise')).toBe(0)
    expect((await readGggDayBytes()).get('Rise')).toBeGreaterThan(0)
  })

  it('reads hourly buckets for short ranges with partners, recent rate and display data', async () => {
    await seed()
    const result = await readGggItemExchange('Rise', 'Currency', 'annul', '24h', NOW)
    expect(result).toMatchObject({ status: 'ok', metadataId: ANNUL, resolution: 'hour', latestHour: LAST_HOUR, totalVolume: 24 * 14 })
    expect(result.volume).toHaveLength(24)
    expect(result.volume[0]).toEqual({ t: LAST_HOUR - 23 * HOUR_MS, v: 14 })
    expect(result.partners.map(partner => partner.id)).toEqual(['divine', 'chaos'])
    expect(result.partners[0]).toMatchObject({ name: 'Divine Orb', type: 'Currency', volumeSelf: 240, rate: 0.3, recentRate: 0.3, hours: 24 })
    expect(result.partners[1]).toMatchObject({ rate: 5, low: 5, high: 5 })
  })

  it('reads day rollups plus the partial day for long ranges and matches the hourly totals', async () => {
    await seed()
    await rollupGggDays('Rise')
    const daily = await readGggItemExchange('Rise', 'Currency', 'annul', '30d', NOW)
    expect(daily.resolution).toBe('day')
    expect(daily.volume.map(bucket => bucket.t)).toEqual([DAY, DAY + DAY_MS, DAY + 2 * DAY_MS])
    expect(daily.volume.map(bucket => bucket.v)).toEqual([24 * 14, 24 * 14, 5 * 14])
    const divine = daily.partners.find(partner => partner.id === 'divine')!
    expect(divine).toMatchObject({ volumeSelf: 53 * 10, hours: 53, low: 0.2, high: 0.3, recentRate: 0.3 })

    await (await useDb()).db.delete((await useDb()).tables.gggExchangeItemDays)
    resetGggItemExchangeCacheForTests()
    const fromHours = await readGggItemExchange('Rise', 'Currency', 'annul', '30d', NOW)
    expect(fromHours.volume).toEqual(daily.volume)
    expect(fromHours.partners).toEqual(daily.partners)
  })

  it('resolves partners via the league catalog', async () => {
    await seed()
    const result = await readGggItemExchange('Rise', 'Currency', 'divine', '24h', NOW)
    const annul = result.partners.find(partner => partner.metadataId === ANNUL)
    expect(annul).toMatchObject({ id: 'annul', type: 'Currency', name: 'Orb of Annulment', image: 'https://example.test/annul.webp' })
    expect(annul?.rate).toBeCloseTo(10 / 3)
  })

  it('reports why there is no data', async () => {
    await seed()
    expect((await readGggItemExchange('Other', 'Currency', 'annul', '24h', NOW)).status).toBe('notRecorded')
    expect((await readGggItemExchange('Rise', 'PrecursorTablets', 'tablet', '24h', NOW)).status).toBe('unmapped')
    await upsertItemCatalog('Rise', 'Currency', [{ id: 'regal', name: 'Regal Orb' }])
    resetGggItemLookupForTests()
    expect((await readGggItemExchange('Rise', 'Currency', 'regal', '24h', NOW)).status).toBe('empty')
    runtime.gggExchange.enabled = false
    expect((await readGggItemExchange('Rise', 'Currency', 'annul', '24h', NOW)).status).toBe('disabled')
  })

  it('prunes day rollups by retention and removed league', async () => {
    await seed()
    await rollupGggDays('Rise')
    const storedDays = async () => {
      const { db, tables } = await useDb()
      const rows = await db.select({ day: tables.gggExchangeItemDays.day }).from(tables.gggExchangeItemDays)
      return [...new Set(rows.map(row => row.day))].sort((a, b) => a - b)
    }
    expect(await storedDays()).toEqual([DAY, DAY + DAY_MS])
    await pruneGggItemDays({ before: DAY + DAY_MS })
    expect(await storedDays()).toEqual([DAY + DAY_MS])
    await pruneGggItemDays({ before: 0, leagues: ['Rise'] })
    expect(await readGggDayCursor('Rise')).toBeNull()
  })
})

describe('GGG league volumes', () => {
  it('sums both sides of every traded pair', () => {
    expect([...sumGggItemVolumes([[[1, 2, 10, 20], [1, 3, 5, 0]], [[2, 3, 4, 6]]])]).toEqual([[1, 10], [2, 24], [3, 6]])
  })

  it('reports the last 24 hours for every cataloged line with an exchange item', async () => {
    await seed()
    await upsertItemCatalog('Rise', 'Currency', [{ id: 'divine', name: 'Divine Orb' }, { id: 'chaos', name: 'Chaos Orb' }])
    await upsertItemCatalog('Rise', 'UniqueWeapons', [{ id: 'unique', name: 'Orb of Annulment' }])
    const result = await readGggLeagueVolumes('Rise', NOW)
    expect(result).toMatchObject({ status: 'ok', latestHour: LAST_HOUR, hours: 24 })
    expect(result.units).toEqual({ 'Currency:annul': 24 * 14, 'Currency:divine': 24 * 3 + 24, 'Currency:chaos': 24 * 45 })
    expect((await readGggLeagueVolumes('Other', NOW)).status).toBe('notRecorded')
    runtime.gggExchange.enabled = false
    expect((await readGggLeagueVolumes('Rise', NOW)).status).toBe('disabled')
  })
})
