import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExchangeOverviewResponse, SchedulerRunResult } from '~~/shared/types/poe'
import type { TradePriceEstimate } from '~~/server/utils/tradeApi'
import type { TradeQueryParams } from '~~/shared/utils/tradeQuery'
import { NO_TRADE_LISTINGS_ERROR } from '~~/shared/types/constants'
import { clearDatabase } from './helpers/database'
import { installNitroGlobals, testStorage, useTempDatabase } from './helpers/nitro'

const getTradePriceEstimate = vi.fn<(league: string, params: TradeQueryParams, values: Record<string, number>) => Promise<TradePriceEstimate | null>>()
const fetchExchange = vi.fn<(league: string, type: string) => Promise<ExchangeOverviewResponse>>()

vi.mock('~~/server/utils/tradeApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~~/server/utils/tradeApi')>()
  return {
    ...actual,
    getTradePriceEstimate: (league: string, params: TradeQueryParams, values: Record<string, number>) => getTradePriceEstimate(league, params, values)
  }
})
vi.mock('~~/server/utils/providers', () => ({
  getExchangeProvider: () => ({ name: 'poe.ninja', fetchExchange })
}))
vi.mock('~~/server/utils/providers/poe2scout', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~~/server/utils/providers/poe2scout')>()
  return { ...actual, fetchCurrentLeagueNames: async () => ['Rise'] }
})

const db = useTempDatabase('trade-tracked')
const configPath = join(db.dir, 'tracked-items.json')
const runtime = {
  snapshot: { leagues: 'Rise', types: 'Currency', intervalMinutes: 60, retentionDays: 125 },
  trade: { enabled: true, searchEnabled: true, itemIntervalMinutes: 120, itemsConfig: configPath }
}
installNitroGlobals(runtime)

function writeConfig(items: Array<Record<string, unknown>>) {
  writeFileSync(configPath, JSON.stringify({ items }))
}

interface TaskResult { result: { skipped?: string, retried?: number, results: SchedulerRunResult[] } }
const task = (await import('~~/server/tasks/snapshot/trade-items')).default as unknown as { run: (event: { payload?: Record<string, unknown> }) => Promise<TaskResult> }
const { TradeRateLimitError } = await import('~~/server/utils/tradeApi')
const { readTradeCurrencyContext } = await import('~~/server/utils/tradeRates')
const { readTrackedItemQuote, readTrackedItemQuotes, upsertTrackedItemQuote } = await import('~~/server/utils/tradeItemQuotes')
const { buildTrackedItemsOverview } = await import('~~/server/utils/tradeItemsOverview')
const { appendSnapshot, readLatestSnapshot } = await import('~~/server/utils/snapshotStore')
const { listSchedulerRetries } = await import('~~/server/utils/schedulerRetryQueue')
const { TRADE_SNAPSHOT_TASK: TRADE_TASK } = await import('~~/server/utils/schedulerDiagnostics')

const BASE_TIME = Date.UTC(2026, 11, 17, 10, 5, 0)
const HOUR_MS = 60 * 60 * 1000
const TRACKED_CACHE_KEY = '/cache:nitro/handlers:poe2-exchange:exchangepoeninjaRiseTrackedItems.json'
const CURRENCY_CACHE_KEY = '/cache:nitro/handlers:poe2-exchange:exchangepoeninjaRiseCurrency.json'
const CURRENCY_RATES = { divine: 1, exalted: 0.0025, chaos: 0.01, regal: 0.002 }

function estimate(price: number): TradePriceEstimate {
  return {
    method: 'trimmed',
    estimatePrimary: price,
    medianPrimary: price,
    minPrimary: price / 2,
    sampleCount: 5,
    skippedRecentCount: 0,
    totalMatches: 50,
    searchId: 'q',
    tradeUrl: 'https://trade',
    fetchedAt: Date.now(),
    listings: []
  }
}

const seedRates = () => appendSnapshot({ t: BASE_TIME, league: 'Rise', type: 'Currency', rates: CURRENCY_RATES })
const seedQuote = (profileId: string, price: number) => upsertTrackedItemQuote({ league: 'Rise', profileId, updatedAt: BASE_TIME, price, totalMatches: 50 })

/** Gets the price of the belt, then GGG refuses the ring, so the amulet is not asked for. */
async function runUntilRateLimit() {
  await seedRates()
  writeConfig([
    { id: 'belt', label: 'Heavy Belt', baseType: 'Heavy Belt', rarity: 'normal', minItemLevel: 82 },
    { id: 'ring', baseType: 'Gold Ring' },
    { id: 'amulet', baseType: 'Gold Amulet' }
  ])
  getTradePriceEstimate
    .mockResolvedValueOnce({ ...estimate(0.04), icon: 'https://web.poecdn.com/gen/image/belt.png' })
    .mockRejectedValueOnce(new TradeRateLimitError('limited', 30_000))
  return task.run({ payload: {} })
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(BASE_TIME)
  getTradePriceEstimate.mockReset()
  fetchExchange.mockReset()
  runtime.trade.enabled = true
  testStorage.items.clear()
  await clearDatabase()
})

afterEach(() => {
  vi.useRealTimers()
})

afterAll(() => db.cleanup())

describe('trade currency context', () => {
  it('fetches and stores a reference Currency snapshot only when ensure is requested', async () => {
    const withoutEnsure = await readTradeCurrencyContext('Empty League')
    expect(withoutEnsure.currencyValues).toEqual({ divine: 1 })
    expect(fetchExchange).not.toHaveBeenCalled()

    fetchExchange.mockRejectedValueOnce(new Error('down'))
    await expect(readTradeCurrencyContext('Empty League', { ensure: true })).resolves.toMatchObject({ primary: 'divine' })

    fetchExchange.mockResolvedValueOnce({
      core: { items: [], rates: { exalted: 400, chaos: 100 }, primary: 'divine' },
      lines: [{ id: 'exalted', primaryValue: 0.0025 }, { id: 'regal', primaryValue: 0.002 }],
      items: []
    })
    const ensured = await readTradeCurrencyContext('Rise', { ensure: true })
    expect(fetchExchange).toHaveBeenLastCalledWith('Rise', 'Currency')
    expect(ensured.currencyValues).toMatchObject({ divine: 1, exalted: 0.0025, regal: 0.002, chaos: 0.01 })
    expect(ensured.typicalPrimaryValues).toEqual({ divine: 1, exalted: 0.0025, chaos: 0.01 })
    expect(ensured.core.rates.exalted).toBeCloseTo(400)
    expect(ensured.core.items.map(item => item.id)).toEqual(['divine', 'exalted', 'chaos'])
    expect(await readLatestSnapshot('Rise', 'Currency')).toBeTruthy()
  })
})

describe('tracked item quotes', () => {
  it('upserts quotes and maps optional fields', async () => {
    await upsertTrackedItemQuote({ league: 'Q', profileId: 'p', updatedAt: 1, price: 2, listingCount: 3 })
    expect(await readTrackedItemQuote('Q', 'p')).toEqual({
      league: 'Q', profileId: 'p', updatedAt: 1, price: 2, listingCount: 3, sampleCount: undefined, totalMatches: undefined, icon: undefined
    })
    await upsertTrackedItemQuote({ league: 'Q', profileId: 'p', updatedAt: 5, price: 4, sampleCount: 6, totalMatches: 7 })
    const quotes = await readTrackedItemQuotes('Q')
    expect(quotes.get('p')).toMatchObject({ updatedAt: 5, price: 4, listingCount: undefined, sampleCount: 6, totalMatches: 7 })
    expect(await readTrackedItemQuote('Q', 'missing')).toBeUndefined()
  })

  it('stores the item icon and keeps it when a later quote has none', async () => {
    const icon = 'https://web.poecdn.com/gen/image/abc/belt.png'
    await upsertTrackedItemQuote({ league: 'Q', profileId: 'i', updatedAt: 1, price: 2, icon })
    await upsertTrackedItemQuote({ league: 'Q', profileId: 'i', updatedAt: 2, price: 3 })
    expect(await readTrackedItemQuote('Q', 'i')).toMatchObject({ updatedAt: 2, price: 3, icon })
    await upsertTrackedItemQuote({ league: 'Q', profileId: 'i', updatedAt: 3, price: 4, icon: `${icon}?v=2` })
    expect((await readTrackedItemQuotes('Q')).get('i')?.icon).toBe(`${icon}?v=2`)
  })
})

describe('snapshot:trade-items task', () => {
  it('skips when trade is disabled or no items are configured', async () => {
    runtime.trade.enabled = false
    await expect(task.run({ payload: {} })).resolves.toMatchObject({ result: { skipped: 'trade disabled' } })
    runtime.trade.enabled = true
    writeConfig([])
    await expect(task.run({ payload: {} })).resolves.toMatchObject({ result: { skipped: 'no enabled items configured' } })
    expect(getTradePriceEstimate).not.toHaveBeenCalled()
  })

  it('stores quotes, stops the league after a rate limit, queues the failure and snapshots tracked items', async () => {
    testStorage.items.set(TRACKED_CACHE_KEY, { value: 'stale' })
    testStorage.items.set(CURRENCY_CACHE_KEY, { value: 'keep' })

    const { result } = await runUntilRateLimit()

    expect(getTradePriceEstimate).toHaveBeenCalledTimes(2)
    const [league, params, values] = getTradePriceEstimate.mock.calls[0]!
    expect(league).toBe('Rise')
    expect(params).toMatchObject({ baseType: 'Heavy Belt', rarity: 'normal', minItemLevel: 82 })
    expect(values).toMatchObject(CURRENCY_RATES)
    expect(result.results).toEqual([
      expect.objectContaining({ profileId: 'belt', ok: true, price: 0.04 }),
      expect.objectContaining({ profileId: 'ring', ok: false, queued: true })
    ])
    expect(await readTrackedItemQuote('Rise', 'belt')).toMatchObject({ price: 0.04, icon: 'https://web.poecdn.com/gen/image/belt.png' })
    expect((await listSchedulerRetries(TRADE_TASK)).map(item => item.queryKey)).toEqual(['ring'])

    expect(testStorage.items.has(TRACKED_CACHE_KEY)).toBe(false)
    expect(testStorage.items.has(CURRENCY_CACHE_KEY)).toBe(true)

    const tracked = await readLatestSnapshot('Rise', 'TrackedItems')
    expect(tracked?.rates).toEqual({ divine: 1, exalted: 0.0025, chaos: 0.01, belt: 0.04 })
    expect(tracked?.volumes).toEqual({ belt: 50 })
  })

  it('retries queued profiles once due and refreshes the tracked snapshot', async () => {
    await runUntilRateLimit()
    getTradePriceEstimate.mockReset()
    vi.setSystemTime(BASE_TIME + 2 * 60 * 1000)
    getTradePriceEstimate.mockResolvedValueOnce(estimate(0.2))
    testStorage.items.set(TRACKED_CACHE_KEY, { value: 'stale' })
    const { result } = await task.run({ payload: { retry: true } })
    expect(testStorage.items.has(TRACKED_CACHE_KEY)).toBe(false)
    expect(getTradePriceEstimate).toHaveBeenCalledTimes(1)
    expect(getTradePriceEstimate.mock.calls[0]?.[1]).toMatchObject({ baseType: 'Gold Ring' })
    expect(result.results).toEqual([expect.objectContaining({ profileId: 'ring', ok: true, retried: true })])
    expect(await listSchedulerRetries(TRADE_TASK)).toEqual([])
    expect((await readLatestSnapshot('Rise', 'TrackedItems'))?.rates).toMatchObject({ belt: 0.04, ring: 0.2 })
  })

  it('only fetches profiles without a quote in the current interval on startup', async () => {
    await runUntilRateLimit()
    await seedQuote('ring', 0.2)
    getTradePriceEstimate.mockReset()
    vi.setSystemTime(BASE_TIME + 5 * 60 * 1000)
    getTradePriceEstimate.mockResolvedValueOnce(estimate(1.5))
    const { result } = await task.run({ payload: { startup: true } })
    expect(getTradePriceEstimate).toHaveBeenCalledTimes(1)
    expect(getTradePriceEstimate.mock.calls[0]?.[1]).toMatchObject({ baseType: 'Gold Amulet' })
    expect(result.results.map(r => r.profileId)).toEqual(['belt', 'ring', 'amulet'])
  })
})

describe('snapshot:trade-items task for changed items', () => {
  const LATER = BASE_TIME + 10 * 60 * 1000

  it('fetches only these items and keeps the others in the snapshot', async () => {
    await seedRates()
    await seedQuote('belt', 0.04)
    vi.setSystemTime(LATER)
    writeConfig([
      { id: 'belt', baseType: 'Heavy Belt' },
      { id: 'hunter', name: 'Headhunter' },
      { id: 'off', name: 'Mageblood', enabled: false }
    ])
    getTradePriceEstimate.mockResolvedValueOnce(estimate(90))
    testStorage.items.set(TRACKED_CACHE_KEY, { value: 'stale' })

    const { result } = await task.run({ payload: { profileIds: ['hunter', 'off', 'gone'] } })

    expect(getTradePriceEstimate).toHaveBeenCalledTimes(1)
    expect(getTradePriceEstimate.mock.calls[0]?.[1]).toMatchObject({ name: 'Headhunter' })
    expect(result.results).toEqual([expect.objectContaining({ profileId: 'hunter', ok: true, price: 90 })])
    expect(testStorage.items.has(TRACKED_CACHE_KEY)).toBe(false)
    expect((await readLatestSnapshot('Rise', 'TrackedItems'))?.rates).toMatchObject({ belt: 0.04, hunter: 90 })
  })

  it('queues every failed item with fresh attempts', async () => {
    await seedRates()
    vi.setSystemTime(LATER)
    writeConfig([{ id: 'typo', name: 'Hedhunter' }, { id: 'other', name: 'Mageblood' }])
    getTradePriceEstimate.mockResolvedValueOnce(null).mockRejectedValueOnce(new TradeRateLimitError('limited', 30_000))
    await task.run({ payload: { profileIds: ['typo', 'other'] } })
    getTradePriceEstimate.mockResolvedValueOnce(null)
    await task.run({ payload: { profileIds: ['typo'] } })

    const retries = await listSchedulerRetries(TRADE_TASK)
    expect(retries.map(({ queryKey, attempts, lastError }) => ({ queryKey, attempts, lastError })).sort((a, b) => a.queryKey.localeCompare(b.queryKey))).toEqual([
      { queryKey: 'other', attempts: 1, lastError: 'limited' },
      { queryKey: 'typo', attempts: 1, lastError: NO_TRADE_LISTINGS_ERROR }
    ])
  })

  it('does nothing when the items are gone by then', async () => {
    writeConfig([{ id: 'belt', baseType: 'Heavy Belt' }])
    await expect(task.run({ payload: { profileIds: ['gone'] } })).resolves.toMatchObject({ result: { results: [] } })
    expect(getTradePriceEstimate).not.toHaveBeenCalled()
  })
})

describe('tracked items overview', () => {
  it('builds lines from quotes with labels without a provider sparkline', async () => {
    writeConfig([
      { id: 'belt', label: 'Heavy Belt', baseType: 'Heavy Belt' },
      { id: 'hh', name: 'Headhunter', baseType: 'Leather Belt' },
      { id: 'no-quote', baseType: 'Nothing' }
    ])
    await seedRates()
    await seedQuote('belt', 0.04)
    await upsertTrackedItemQuote({ league: 'Rise', profileId: 'hh', updatedAt: BASE_TIME, price: 100, totalMatches: 3, icon: 'https://web.poecdn.com/gen/image/hh.png' })
    await appendSnapshot({ t: BASE_TIME - 2 * HOUR_MS, league: 'Rise', type: 'TrackedItems', rates: { belt: 0.02 } })
    await appendSnapshot({ t: BASE_TIME - HOUR_MS, league: 'Rise', type: 'TrackedItems', rates: { belt: 0.03 } })

    const overview = await buildTrackedItemsOverview('Rise')
    expect(overview.lines.map(line => [line.id, line.name, line.listingCount])).toEqual([
      ['belt', 'Heavy Belt', 50],
      ['hh', 'Headhunter (Leather Belt)', 3]
    ])
    expect(overview.lines.every(line => line.sparkline === undefined)).toBe(true)
    expect(overview.lines.find(line => line.id === 'hh')?.image).toBe('https://web.poecdn.com/gen/image/hh.png')
    expect(overview.items.find(item => item.id === 'hh')?.image).toBe('https://web.poecdn.com/gen/image/hh.png')
    expect(overview.core.primary).toBe('divine')
  })
})
