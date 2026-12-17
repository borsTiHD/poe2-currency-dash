import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installNitroGlobals, jsonResponse, settleWithTimers } from './helpers/nitro'

installNitroGlobals({ trade: { userAgent: 'test-trade-agent/1.0' }, public: { appVersion: '1.0.0' } })

const {
  getTradePriceEstimate,
  resetTradeRateLimiterForTests,
  TradeApiError,
  TradeRateLimitError
} = await import('~~/server/utils/tradeApi')

const fetchMock = vi.fn<typeof fetch>()
const CURRENCY_VALUES = { divine: 1, exalted: 0.01, chaos: 0.05 }
const PARAMS = { baseType: 'Heavy Belt', rarity: 'normal' as const }

function searchResponse(ids: string[], extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return jsonResponse({ id: 'query-1', result: ids, total: ids.length * 10, ...extra }, { headers })
}

function fetchResponse(prices: Array<{ amount: unknown, currency: unknown } | null>) {
  return jsonResponse({
    result: prices.map(price => (price === null ? null : { listing: { price } }))
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  resetTradeRateLimiterForTests()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('getTradePriceEstimate', () => {
  it('searches, fetches the first listings and converts prices to the primary currency', async () => {
    fetchMock
      .mockResolvedValueOnce(searchResponse(['a', 'b', 'c', 'd']))
      .mockResolvedValueOnce(fetchResponse([
        { amount: 100, currency: 'exalted' },
        { amount: 2, currency: 'Divine' },
        { amount: 10, currency: 'chaos' },
        { amount: 5, currency: 'unknown-currency' },
        null
      ]))

    const estimate = await settleWithTimers(getTradePriceEstimate('Rise League', PARAMS, CURRENCY_VALUES, { maxListings: 3 }), vi)

    const [searchUrl, searchInit] = fetchMock.mock.calls[0]!
    expect(searchUrl).toBe('https://www.pathofexile.com/api/trade2/search/poe2/Rise%20League')
    expect(searchInit?.method).toBe('POST')
    expect(JSON.parse(String(searchInit?.body))).toMatchObject({ query: { type: 'Heavy Belt' }, sort: { price: 'asc' } })
    expect(searchInit?.headers).toMatchObject({ 'User-Agent': 'test-trade-agent/1.0', 'Content-Type': 'application/json' })

    const [fetchUrl] = fetchMock.mock.calls[1]!
    expect(fetchUrl).toBe('https://www.pathofexile.com/api/trade2/fetch/a,b,c?query=query-1&realm=poe2')

    expect(estimate).toMatchObject({
      minPrimary: 0.5,
      medianPrimary: 1,
      sampleCount: 3,
      totalMatches: 40,
      searchId: 'query-1',
      tradeUrl: 'https://www.pathofexile.com/trade2/search/poe2/Rise%20League/query-1'
    })
    expect(estimate?.listings.map(l => l.currency)).toEqual(['exalted', 'divine', 'chaos'])
  })

  it('averages the two middle values for an even sample count', async () => {
    fetchMock
      .mockResolvedValueOnce(searchResponse(['a', 'b']))
      .mockResolvedValueOnce(fetchResponse([{ amount: 1, currency: 'divine' }, { amount: 3, currency: 'divine' }]))
    const estimate = await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi)
    expect(estimate?.medianPrimary).toBe(2)
  })

  it('returns null without results or without convertible listings', async () => {
    fetchMock.mockResolvedValueOnce(searchResponse([]))
    await expect(settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi)).resolves.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    fetchMock
      .mockResolvedValueOnce(searchResponse(['a']))
      .mockResolvedValueOnce(fetchResponse([{ amount: 0, currency: 'divine' }, { amount: 'x', currency: 'divine' }]))
    await expect(settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi)).resolves.toBeNull()
  })

  it('maps search payload errors and HTTP errors to TradeApiError', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { code: 2, message: 'Invalid query' } }))
    await expect(settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi))
      .rejects.toMatchObject({ name: 'TradeApiError', statusCode: 400, message: 'Invalid query' })

    fetchMock.mockResolvedValueOnce(new Response('<html><title>502 Bad Gateway</title></html>', { status: 502 }))
    const error = await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi).catch(err => err)
    expect(error).toBeInstanceOf(TradeApiError)
    expect(error).toMatchObject({ statusCode: 502, message: 'Trade API request failed: 502 Bad Gateway' })
  })
})

describe('trade rate limiting', () => {
  it('turns 429 into TradeRateLimitError and blocks further requests during the cooldown', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '60' } }))
    const first = await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi).catch(err => err)
    expect(first).toBeInstanceOf(TradeRateLimitError)
    expect(first).toMatchObject({ retryAfterMs: 60_000, budgetExceeded: false })

    const second = await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES, { maxWaitMs: 5_000 }), vi).catch(err => err)
    expect(second).toBeInstanceOf(TradeRateLimitError)
    expect(second.budgetExceeded).toBe(true)
    expect(second.retryAfterMs).toBeGreaterThan(50_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('adopts the rate-limit rules from response headers', async () => {
    const limitHeaders = { 'x-rate-limit-ip': '2:60:120', 'x-rate-limit-ip-state': '1:60:0' }
    fetchMock.mockImplementation(async () => searchResponse([], {}, limitHeaders))

    await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi)
    await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const blocked = await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES, { maxWaitMs: 10_000 }), vi).catch(err => err)
    expect(blocked).toBeInstanceOf(TradeRateLimitError)
    expect(blocked.budgetExceeded).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('honours an active restriction from the rate-limit state header', async () => {
    fetchMock.mockResolvedValueOnce(searchResponse([], {}, { 'x-rate-limit-ip': '10:60:60', 'x-rate-limit-ip-state': '11:60:300' }))
    await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi)

    const blocked = await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES, { maxWaitMs: 60_000 }), vi).catch(err => err)
    expect(blocked).toBeInstanceOf(TradeRateLimitError)
    expect(blocked.retryAfterMs).toBeGreaterThan(290_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('waits for the minimum spacing between requests instead of failing', async () => {
    fetchMock.mockImplementation(async () => searchResponse([]))
    const startedAt = Date.now()
    await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi, 50)
    await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi, 50)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(750)
  })
})
