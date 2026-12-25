import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExchangeOverviewResponse } from '~~/shared/types/poe'
import { GGG_REFERENCE_ITEM_IDS } from '~~/shared/utils/gggItems'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const fetchExchange = vi.fn<(league: string, type: string) => Promise<ExchangeOverviewResponse>>()
let providerName = 'poe.ninja'
vi.mock('~~/server/utils/providers', () => ({
  getExchangeProvider: () => ({ name: providerName, fetchExchange }),
  resolveExchangeProviderName: () => providerName
}))

const tempDb = useTempDatabase('ggg-overview')
const runtime = {
  snapshot: { leagues: 'Rise', types: 'Currency,Runes,UniqueJewels', intervalMinutes: 60, retentionDays: 125 },
  trade: { enabled: false },
  gggExchange: { enabled: true, prices: true as boolean | string }
}
installNitroGlobals(runtime)

const overviewModule = await import('~~/server/utils/gggOverview')
const { findGggMetadataDue, loadGggOverview, readGggPriceOrigins, readGggPricedTypes, readGggPricesStatus, refreshGggPrices, rememberProviderMetadata, resetGggOverviewForTests } = overviewModule
const { ensureGggItemIndexes, storeGggExchangeHour } = await import('~~/server/utils/gggExchangeStore')
const { resetGggItemLookupForTests } = await import('~~/server/utils/gggItemLookup')
const { upsertItemCatalog, readItemCatalog } = await import('~~/server/utils/itemCatalog')
const { onSnapshotStored, readLatestSnapshot } = await import('~~/server/utils/snapshotStore')
const { resolveRecordingInfo } = await import('~~/server/utils/recording')
const { useDb } = await import('~~/server/utils/db')
const task = (await import('~~/server/tasks/snapshot/exchange')).default as unknown as { run: (event: { payload?: Record<string, unknown> }) => Promise<unknown> }

const HOUR_MS = 3_600_000
const LATEST = Date.UTC(2026, 11, 20, 14)
const NOW = LATEST + HOUR_MS + 6 * 60_000
const ANNUL = 'Metadata/Items/Currency/CurrencyRemoveMod'
let ids: { annul: number, divine: number, exalted: number, chaos: number }

function row(a: number, b: number, volA: number, volB: number): number[] {
  return [a, b, volA, volB, 1, 1, 1, 1, 0, 0, 0, 0]
}

async function storeHours(latest: number, count: number, annulChaos: number) {
  for (let offset = 0; offset < count; offset++) {
    await storeGggExchangeHour('Rise', latest - offset * HOUR_MS, [
      row(ids.divine, ids.exalted, 10, 3000),
      row(ids.divine, ids.chaos, 10, 250),
      row(ids.annul, ids.chaos, 10, annulChaos)
    ])
  }
}

function providerOverview(lines: ExchangeOverviewResponse['lines']): ExchangeOverviewResponse {
  return { core: { items: [], rates: { exalted: 290, chaos: 24 }, primary: 'divine' }, lines, items: lines.map(line => ({ id: line.id, name: line.name ?? line.id })) }
}

const CURRENCY = [
  { id: 'annul', name: 'Orb of Annulment' },
  { id: 'divine', name: 'Divine Orb' },
  { id: 'exalted', name: 'Exalted Orb' },
  { id: 'chaos', name: 'Chaos Orb' }
]

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  providerName = 'poe.ninja'
  runtime.gggExchange.enabled = true
  runtime.gggExchange.prices = true
  fetchExchange.mockReset()
  resetGggOverviewForTests()
  resetGggItemLookupForTests()
  const { db, tables } = await useDb()
  await db.delete(tables.snapshots)
  await db.delete(tables.gggExchangeHours)
  await db.delete(tables.itemCatalog)
  const index = await ensureGggItemIndexes([ANNUL, ...Object.values(GGG_REFERENCE_ITEM_IDS)])
  ids = {
    annul: index.get(ANNUL)!,
    divine: index.get(GGG_REFERENCE_ITEM_IDS.divine)!,
    exalted: index.get(GGG_REFERENCE_ITEM_IDS.exalted)!,
    chaos: index.get(GGG_REFERENCE_ITEM_IDS.chaos)!
  }
  await storeHours(LATEST, 6, 200)
  await upsertItemCatalog('Rise', 'Currency', CURRENCY)
})

afterAll(() => {
  vi.useRealTimers()
  tempDb.cleanup()
})

describe('loadGggOverview', () => {
  it('calculates prices, volumes and reference rates from the newest six hours', async () => {
    const overview = await loadGggOverview('Rise', 'Currency')
    expect(overview?.pricesUntil).toBe(LATEST + HOUR_MS)
    expect(overview?.core).toMatchObject({ primary: 'divine' })
    expect(overview?.core.rates.exalted).toBeCloseTo(300, 0)
    expect(overview?.core.rates.chaos).toBeCloseTo(25, 5)
    expect(overview?.lines.find(line => line.id === 'annul')).toMatchObject({ name: 'Orb of Annulment', primaryValue: 0.8, volumePrimaryValue: 8 })
  })

  it('names the currency behind a price and the direct rates in the others', async () => {
    await storeGggExchangeHour('Rise', LATEST, [
      row(ids.divine, ids.exalted, 10, 3000),
      row(ids.divine, ids.chaos, 10, 250),
      row(ids.annul, ids.chaos, 100, 2000),
      row(ids.annul, ids.divine, 30, 27)
    ])
    resetGggOverviewForTests()
    const lines = (await loadGggOverview('Rise', 'Currency'))!.lines
    expect(lines.find(line => line.id === 'annul')).toMatchObject({ tradeCurrency: 'chaos', directRates: { divine: 0.9 } })
    expect(lines.find(line => line.id === 'exalted')).toMatchObject({ tradeCurrency: 'divine', directRates: {} })
    expect(lines.find(line => line.id === 'divine')?.tradeCurrency).toBeUndefined()
    expect(lines.every(line => line.maxVolumeCurrency === undefined)).toBe(true)

    const catalog = await readItemCatalog('Rise', 'Currency')
    expect((await readGggPriceOrigins('Rise', 'Currency', catalog)).get('annul')).toEqual({ tradeCurrency: 'chaos', directRates: { divine: 0.9 } })
    runtime.gggExchange.prices = 'false'
    expect((await readGggPriceOrigins('Rise', 'Currency', catalog)).size).toBe(0)
  })

  it('adds a daily trend that starts at the oldest known price of the week', async () => {
    await storeHours(LATEST - 2 * 24 * HOUR_MS, 6, 100)
    resetGggOverviewForTests()
    const annul = (await loadGggOverview('Rise', 'Currency'))?.lines.find(line => line.id === 'annul')
    expect(annul?.sparkline).toEqual({ totalChange: 100, data: [null, null, null, null, null, 0, null, 100] })
  })

  it('leaves the answer to the provider when the hours cannot be used', async () => {
    expect(await loadGggOverview('Standard', 'Currency')).toBeNull()
    expect(await loadGggOverview('Rise', 'UniqueJewels')).toBeNull()
    expect(await loadGggOverview('Rise', 'Essences')).toBeNull()
    expect(await loadGggOverview('Rise', 'Runes')).toBeNull()
    expect(await loadGggOverview('Rise', 'Currency', LATEST + 4 * HOUR_MS + 1)).toBeNull()

    providerName = 'poe2scout'
    expect(await loadGggOverview('Rise', 'Currency')).toBeNull()
    expect(await readGggPricesStatus()).toEqual({ state: 'provider', categories: 0 })
    providerName = 'poe.ninja'
    runtime.gggExchange.prices = 'false'
    expect(await loadGggOverview('Rise', 'Currency')).toBeNull()
    expect(await readGggPricesStatus()).toEqual({ state: 'off', categories: 0 })
  })

  it('waits for six complete hours', async () => {
    const { db, tables } = await useDb()
    await db.delete(tables.gggExchangeHours)
    await storeHours(LATEST, 5, 200)
    expect(await loadGggOverview('Rise', 'Currency')).toBeNull()
    expect(await readGggPricesStatus()).toEqual({ state: 'waiting', categories: 0 })
  })
})

describe('provider metadata', () => {
  it('keeps provider prices only for lines without an exchange item', async () => {
    await rememberProviderMetadata('Rise', 'Currency', providerOverview([
      { id: 'annul', name: 'Orb of Annulment', primaryValue: 5 },
      { id: 'brand-new', name: 'Brand New Orb', primaryValue: 7, volumePrimaryValue: 1 }
    ]))
    const lines = (await loadGggOverview('Rise', 'Currency'))!.lines
    expect(lines.find(line => line.id === 'annul')?.primaryValue).toBe(0.8)
    expect(lines.find(line => line.id === 'brand-new')?.primaryValue).toBe(7)

    await storeHours(LATEST + 4 * HOUR_MS, 6, 200)
    const later = await loadGggOverview('Rise', 'Currency', NOW + 4 * HOUR_MS)
    expect(later?.lines.some(line => line.id === 'brand-new')).toBe(false)
  })

  it('is due without names, after a day and every hour while lines have no exchange item', async () => {
    expect(await readGggPricedTypes('Rise')).toEqual(['Currency', 'Runes'])
    expect([...await findGggMetadataDue('Rise')]).toEqual(['Runes'])
    await rememberProviderMetadata('Rise', 'Runes', providerOverview([{ id: 'odd-rune', name: 'Odd Rune', primaryValue: 1 }]))
    expect([...await findGggMetadataDue('Rise')]).toEqual([])

    await storeHours(LATEST + HOUR_MS, 1, 200)
    vi.setSystemTime(NOW + HOUR_MS)
    expect([...await findGggMetadataDue('Rise')]).toEqual(['Runes'])

    await storeHours(LATEST + 24 * HOUR_MS, 6, 200)
    vi.setSystemTime(NOW + 24 * HOUR_MS)
    expect([...await findGggMetadataDue('Rise')]).toEqual(['Currency', 'Runes'])
  })

  it('is due at once when an item is traded that no category lists', async () => {
    await upsertItemCatalog('Rise', 'Runes', [{ id: 'chaos-rune', name: 'Chaos Orb' }])
    const { db, tables } = await useDb()
    await db.delete(tables.itemCatalog)
    await upsertItemCatalog('Rise', 'Currency', CURRENCY.slice(1))
    await upsertItemCatalog('Rise', 'Runes', [{ id: 'chaos-rune', name: 'Chaos Orb' }])
    resetGggItemLookupForTests()
    expect([...await findGggMetadataDue('Rise')]).toEqual(['Currency', 'Runes'])
    await rememberProviderMetadata('Rise', 'Currency', providerOverview([{ id: 'divine', name: 'Divine Orb', primaryValue: 1 }]))
    expect([...await findGggMetadataDue('Rise')]).toEqual(['Runes'])
  })
})

describe('snapshots from exchange hours', () => {
  it('asks the provider only for categories without GGG prices and for missing names', async () => {
    fetchExchange.mockImplementation(async (_league, type) => providerOverview(type === 'Runes'
      ? [{ id: 'my-rune', name: 'Orb of Annulment', primaryValue: 9 }]
      : [{ id: 'jewel', name: 'Jewel', primaryValue: 3 }]))
    await task.run({ payload: {} })
    expect(fetchExchange.mock.calls.map(call => call[1])).toEqual(['Runes', 'UniqueJewels'])
    expect((await readLatestSnapshot('Rise', 'Currency'))?.rates.annul).toBe(0.8)
    expect((await readLatestSnapshot('Rise', 'Runes'))?.rates).toMatchObject({ 'my-rune': 0.8, 'divine': 1 })
    expect((await readLatestSnapshot('Rise', 'UniqueJewels'))?.rates.jewel).toBe(3)

    fetchExchange.mockClear()
    await task.run({ payload: {} })
    expect(fetchExchange.mock.calls.map(call => call[1])).toEqual(['UniqueJewels'])
  })

  it('keeps recording prices when the names cannot be refreshed', async () => {
    fetchExchange.mockRejectedValue(new Error('down'))
    await storeHours(LATEST + 25 * HOUR_MS, 6, 200)
    vi.setSystemTime(NOW + 25 * HOUR_MS)
    await task.run({ payload: {} })
    expect((await readLatestSnapshot('Rise', 'Currency'))?.rates.annul).toBe(0.8)
    expect(await readLatestSnapshot('Rise', 'Runes')).toBeUndefined()
  })

  it('updates the running snapshot after new hours, so alerts see it, without touching the catalog', async () => {
    const before = (await readItemCatalog('Rise', 'Currency')).get('annul')!.updatedAt
    const listener = vi.fn()
    const unsubscribe = onSnapshotStored(listener)
    vi.setSystemTime(NOW + 60_000)
    await refreshGggPrices(['Rise'])
    unsubscribe()
    expect(listener).toHaveBeenCalledOnce()
    expect(listener.mock.calls[0]![0]).toMatchObject({ league: 'Rise', type: 'Currency', rates: { annul: 0.8 } })
    expect((await readLatestSnapshot('Rise', 'Currency'))?.source).toBeUndefined()
    expect((await readItemCatalog('Rise', 'Currency')).get('annul')!.updatedAt).toBe(before)
  })

  it('uses own snapshots for the 7 day range of GGG priced categories', async () => {
    expect((await resolveRecordingInfo()).weekCovered).toEqual({ Rise: ['Currency', 'Runes'] })
  })
})
