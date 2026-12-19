import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TradeSearchResponse } from '~~/shared/types/poe'
import type { TradePriceEstimate } from '~~/server/utils/tradeApi'
import { createTestError, installNitroGlobals } from './helpers/nitro'

const getTradePriceEstimate = vi.fn<(...args: unknown[]) => Promise<TradePriceEstimate | null>>()
const assertKnownLeague = vi.fn<(league: string) => Promise<void>>()

vi.mock('~~/server/utils/tradeApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~~/server/utils/tradeApi')>()
  return { ...actual, getTradePriceEstimate: (...args: unknown[]) => getTradePriceEstimate(...args) }
})
vi.mock('~~/server/utils/leagues', () => ({
  assertKnownLeague: (league: string) => assertKnownLeague(league)
}))
vi.mock('~~/server/utils/tradeRates', () => ({
  readTradeCurrencyContext: async () => ({
    primary: 'divine',
    currencyValues: { divine: 1, exalted: 0.01 },
    typicalPrimaryValues: { divine: 1, exalted: 0.01, chaos: 0.05 },
    core: { items: [], rates: {}, primary: 'divine' }
  })
}))

interface FakeEvent {
  ip: string
  forwardedFor?: string
  headers: Record<string, unknown>
}

let query: Record<string, unknown> = {}
const runtime: { trade: { enabled: boolean, searchEnabled: boolean, userAgent: string }, trustProxy: boolean | string } = { trade: { enabled: true, searchEnabled: true, userAgent: 'test' }, trustProxy: false }
installNitroGlobals(runtime, () => query)
const globals = globalThis as unknown as Record<string, unknown>
globals.getRequestIP = (event: FakeEvent) => event.ip
globals.getRequestHeader = (event: FakeEvent, name: string) => (name === 'x-forwarded-for' ? event.forwardedFor : undefined)
globals.setResponseHeader = (event: FakeEvent, name: string, value: unknown) => {
  event.headers[name] = value
}

const { TradeApiError, TradeRateLimitError } = await import('~~/server/utils/tradeApi')
const { resetTradeSearchLimiterForTests } = await import('~~/server/utils/tradeSearchLimiter')
const { LIMIT_DEFAULTS } = await import('~~/server/utils/limits')
const handler = (await import('~~/server/api/trade/search.get')).default as unknown as (event: FakeEvent) => Promise<TradeSearchResponse>

let ipCounter = 0
function newEvent(overrides: Partial<FakeEvent> = {}): FakeEvent {
  ipCounter++
  return { ip: `10.0.0.${ipCounter}`, headers: {}, ...overrides }
}

let searchCounter = 0
function uniqueSearch(extra: Record<string, unknown> = {}) {
  searchCounter++
  return { league: 'Rise', baseType: `Base ${searchCounter}`, ...extra }
}

function estimate(overrides: Partial<TradePriceEstimate> = {}): TradePriceEstimate {
  return {
    method: 'trimmed',
    estimatePrimary: 0.5,
    medianPrimary: 0.4,
    minPrimary: 0.25,
    sampleCount: 4,
    skippedRecentCount: 0,
    totalMatches: 40,
    searchId: 'abc',
    tradeUrl: 'https://www.pathofexile.com/trade2/search/poe2/Rise/abc',
    fetchedAt: 1,
    icon: 'https://web.poecdn.com/gen/image/base.png',
    listings: [],
    ...overrides
  }
}

beforeEach(() => {
  query = {}
  runtime.trade.enabled = true
  runtime.trade.searchEnabled = true
  runtime.trustProxy = false
  resetTradeSearchLimiterForTests()
  getTradePriceEstimate.mockReset().mockResolvedValue(estimate())
  assertKnownLeague.mockReset().mockResolvedValue(undefined)
})

describe('GET /api/trade/search', () => {
  it('validates input, feature flags and the league', async () => {
    await expect(handler(newEvent())).rejects.toMatchObject({ statusCode: 400 })

    query = { league: 'Rise' }
    await expect(handler(newEvent())).rejects.toMatchObject({ statusCode: 400 })

    query = uniqueSearch({ rarity: 'legendary' })
    await expect(handler(newEvent())).rejects.toMatchObject({ statusCode: 400 })

    runtime.trade.searchEnabled = false
    query = uniqueSearch()
    await expect(handler(newEvent())).rejects.toMatchObject({ statusCode: 403 })
    runtime.trade.enabled = false
    runtime.trade.searchEnabled = true
    await expect(handler(newEvent())).rejects.toMatchObject({ statusCode: 403 })
    runtime.trade.enabled = true

    assertKnownLeague.mockRejectedValueOnce(createTestError({ statusCode: 400, statusMessage: 'Unknown league' }))
    await expect(handler(newEvent())).rejects.toMatchObject({ statusCode: 400 })
    expect(getTradePriceEstimate).not.toHaveBeenCalled()
  })

  it('returns typical-currency prices and serves repeated searches from cache without cooldown', async () => {
    query = uniqueSearch({ rarity: 'magic', minItemLevel: '82', corrupted: 'false' })
    const event = newEvent()
    const first = await handler(event)
    expect(first.quote).toMatchObject({ estimate: 0.5, median: 0.4, min: 0.25, cached: false, primary: 'divine', icon: 'https://web.poecdn.com/gen/image/base.png' })
    expect(first.quote?.prices.divine).toBeCloseTo(0.5)
    expect(first.quote?.prices.exalted).toBeCloseTo(50)
    expect(first.quote?.prices.chaos).toBeCloseTo(10)
    expect(getTradePriceEstimate.mock.calls[0]?.[1]).toMatchObject({ rarity: 'magic', minItemLevel: 82, corrupted: false, instantBuyout: true, onlineOnly: true })

    const second = await handler(event)
    expect(second.quote?.cached).toBe(true)
    expect(getTradePriceEstimate).toHaveBeenCalledTimes(1)
  })

  it('enforces a per-IP cooldown for uncached searches', async () => {
    const event = newEvent()
    query = uniqueSearch()
    await handler(event)
    query = uniqueSearch()
    const error = await handler(event).catch(err => err)
    expect(error).toMatchObject({ statusCode: 429 })
    expect(error.data.tradeUrl).toContain('https://www.pathofexile.com/trade2/search/poe2/Rise/')
    expect(event.headers['Retry-After']).toBeGreaterThan(0)

    await expect(handler(newEvent())).resolves.toBeTruthy()
  })

  it('only trusts X-Forwarded-For when NUXT_TRUST_PROXY is enabled', async () => {
    query = uniqueSearch()
    await handler(newEvent({ ip: '192.168.1.1', forwardedFor: '1.1.1.1' }))
    query = uniqueSearch()
    await expect(handler(newEvent({ ip: '192.168.1.1', forwardedFor: '2.2.2.2' }))).rejects.toMatchObject({ statusCode: 429 })

    runtime.trustProxy = true
    query = uniqueSearch()
    await handler(newEvent({ ip: '192.168.1.2', forwardedFor: '3.3.3.3' }))
    query = uniqueSearch()
    await expect(handler(newEvent({ ip: '192.168.1.2', forwardedFor: '4.4.4.4' }))).resolves.toBeTruthy()
  })

  it('ignores client-supplied left-most X-Forwarded-For entries', async () => {
    runtime.trustProxy = true
    query = uniqueSearch()
    await handler(newEvent({ ip: '192.168.1.3', forwardedFor: 'spoof-1, 5.5.5.5' }))
    query = uniqueSearch()
    await expect(handler(newEvent({ ip: '192.168.1.3', forwardedFor: 'spoof-2, 5.5.5.5' }))).rejects.toMatchObject({ statusCode: 429 })

    runtime.trustProxy = '2'
    query = uniqueSearch()
    await handler(newEvent({ ip: '192.168.1.4', forwardedFor: 'spoof-3, 6.6.6.6, 172.16.0.1' }))
    query = uniqueSearch()
    await expect(handler(newEvent({ ip: '192.168.1.4', forwardedFor: 'spoof-4, 6.6.6.6, 172.16.0.1' }))).rejects.toMatchObject({ statusCode: 429 })
  })

  it('caps uncached searches server-wide per minute and in parallel', async () => {
    for (let i = 0; i < LIMIT_DEFAULTS.trade.searchMaxPerMinute; i++) {
      query = uniqueSearch()
      await handler(newEvent())
    }
    query = uniqueSearch()
    const event = newEvent()
    await expect(handler(event)).rejects.toMatchObject({ statusCode: 503 })
    expect(event.headers['Retry-After']).toBeGreaterThan(0)

    resetTradeSearchLimiterForTests()
    const pending: Array<(value: TradePriceEstimate) => void> = []
    getTradePriceEstimate.mockImplementation(() => new Promise((resolve) => {
      pending.push(resolve)
    }))
    query = uniqueSearch()
    const first = handler(newEvent())
    query = uniqueSearch()
    const second = handler(newEvent())
    query = uniqueSearch()
    await expect(handler(newEvent())).rejects.toMatchObject({ statusCode: 503 })
    await vi.waitFor(() => expect(pending).toHaveLength(2))
    for (const resolve of pending) resolve(estimate())
    await expect(Promise.all([first, second])).resolves.toHaveLength(2)
    query = uniqueSearch()
    getTradePriceEstimate.mockResolvedValue(estimate())
    await expect(handler(newEvent())).resolves.toBeTruthy()
  })

  it('caches empty results with a message', async () => {
    getTradePriceEstimate.mockResolvedValueOnce(null)
    query = uniqueSearch()
    const first = await handler(newEvent())
    expect(first).toMatchObject({ quote: null, message: 'No matching listings found.' })
    const second = await handler(newEvent())
    expect(second).toMatchObject({ quote: null, message: 'No matching listings found.' })
    expect(getTradePriceEstimate).toHaveBeenCalledTimes(1)
  })

  it('maps trade rate limits and API errors to HTTP errors with a fallback trade URL', async () => {
    getTradePriceEstimate.mockRejectedValueOnce(new TradeRateLimitError('limited', 12_300, false))
    query = uniqueSearch()
    const limitedEvent = newEvent()
    await expect(handler(limitedEvent)).rejects.toMatchObject({ statusCode: 429, data: { tradeUrl: expect.stringContaining('/trade2/search/poe2/Rise/') } })
    expect(limitedEvent.headers['Retry-After']).toBe(13)

    getTradePriceEstimate.mockRejectedValueOnce(new TradeRateLimitError('busy', 500, true))
    query = uniqueSearch()
    const busyEvent = newEvent()
    await expect(handler(busyEvent)).rejects.toMatchObject({ statusCode: 503 })
    expect(busyEvent.headers['Retry-After']).toBe(1)

    getTradePriceEstimate.mockRejectedValueOnce(new TradeApiError('Invalid query', 400))
    query = uniqueSearch()
    await expect(handler(newEvent())).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Invalid query' })
  })
})
