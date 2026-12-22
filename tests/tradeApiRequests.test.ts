import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installNitroGlobals, jsonResponse, settleWithTimers } from './helpers/nitro'

installNitroGlobals({ trade: {}, contact: 'trade@example.com', public: { appVersion: '1.0.0' } })

const {
  getTradePriceEstimate,
  readTradeRateLimits,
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

function indexedResponse(entries: Array<{ amount: number, indexed?: string }>) {
  return jsonResponse({
    result: entries.map(({ amount, indexed }) => ({ listing: { price: { amount, currency: 'divine' }, ...(indexed ? { indexed } : {}) } }))
  })
}

function fetchResponse(prices: Array<{ amount: unknown, currency: unknown } | null>, icons: unknown[] = []) {
  return jsonResponse({
    result: prices.map((price, index) => (price === null
      ? null
      : { listing: { price }, ...(index < icons.length ? { item: { icon: icons[index] } } : {}) }))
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
    expect(searchInit?.headers).toMatchObject({ 'User-Agent': 'poe2-currency-dash/1.0.0 (self-hosted dashboard; +https://github.com/borsTiHD/poe2-currency-dash; contact: trade@example.com)', 'Content-Type': 'application/json' })

    const [fetchUrl] = fetchMock.mock.calls[1]!
    expect(fetchUrl).toBe('https://www.pathofexile.com/api/trade2/fetch/a,b,c?query=query-1&realm=poe2')

    expect(estimate).toMatchObject({
      estimatePrimary: 1,
      minPrimary: 0.5,
      medianPrimary: 1,
      sampleCount: 3,
      totalMatches: 40,
      searchId: 'query-1',
      tradeUrl: 'https://www.pathofexile.com/trade2/search/poe2/Rise%20League/query-1'
    })
    expect(estimate?.listings.map(l => l.currency)).toEqual(['exalted', 'divine', 'chaos'])
  })

  it('skips recently indexed listings and refills the sample with one extra fetch chunk', async () => {
    vi.setSystemTime(new Date('2026-12-19T16:00:00Z'))
    const ids = Array.from({ length: 25 }, (_, i) => `id${i}`)
    const fresh = '2026-12-19T15:59:50Z'
    const old = '2026-12-19T15:00:00Z'
    fetchMock
      .mockResolvedValueOnce(searchResponse(ids))
      .mockResolvedValueOnce(indexedResponse([
        { amount: 0.1, indexed: fresh },
        { amount: 0.1, indexed: fresh },
        ...Array.from({ length: 8 }, () => ({ amount: 1, indexed: old }))
      ]))
      .mockResolvedValueOnce(indexedResponse(Array.from({ length: 10 }, () => ({ amount: 1, indexed: old }))))
      .mockResolvedValueOnce(indexedResponse(Array.from({ length: 5 }, () => ({ amount: 1 }))))

    const estimate = await settleWithTimers(getTradePriceEstimate('Rise League', PARAMS, CURRENCY_VALUES, { maxListings: 20, minListingAgeMs: 30_000 }), vi)

    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(fetchMock.mock.calls[3]![0]).toContain('/fetch/id20,id21,id22,id23,id24?')
    expect(estimate).toMatchObject({ sampleCount: 20, skippedRecentCount: 2, minPrimary: 1 })
  })

  it('keeps fresh listings when the minimum age is off', async () => {
    vi.setSystemTime(new Date('2026-12-19T16:00:00Z'))
    fetchMock
      .mockResolvedValueOnce(searchResponse(['a', 'b']))
      .mockResolvedValueOnce(indexedResponse([{ amount: 0.1, indexed: '2026-12-19T15:59:59Z' }, { amount: 1 }]))

    const estimate = await settleWithTimers(getTradePriceEstimate('Rise League', PARAMS, CURRENCY_VALUES, { maxListings: 2 }), vi)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(estimate).toMatchObject({ sampleCount: 2, skippedRecentCount: 0, minPrimary: 0.1 })
  })

  it('takes the first trusted item icon from the fetched listings', async () => {
    fetchMock
      .mockResolvedValueOnce(searchResponse(['a', 'b', 'c']))
      .mockResolvedValueOnce(fetchResponse(
        [{ amount: 1, currency: 'divine' }, { amount: 2, currency: 'divine' }, { amount: 3, currency: 'divine' }],
        ['https://evil.example/icon.png', 'not a url', 'https://web.poecdn.com/gen/image/abc/belt.png']
      ))

    const estimate = await settleWithTimers(getTradePriceEstimate('Rise', PARAMS, CURRENCY_VALUES), vi)
    expect(estimate?.icon).toBe('https://web.poecdn.com/gen/image/abc/belt.png')
  })

  it('leaves the icon empty when listings carry no item icon', async () => {
    fetchMock
      .mockResolvedValueOnce(searchResponse(['a']))
      .mockResolvedValueOnce(fetchResponse([{ amount: 1, currency: 'divine' }], ['http://web.poecdn.com/gen/image/x.png']))

    const estimate = await settleWithTimers(getTradePriceEstimate('Rise', PARAMS, CURRENCY_VALUES), vi)
    expect(estimate?.icon).toBeUndefined()
  })

  it('averages the two middle values for an even sample count', async () => {
    fetchMock
      .mockResolvedValueOnce(searchResponse(['a', 'b']))
      .mockResolvedValueOnce(fetchResponse([{ amount: 1, currency: 'divine' }, { amount: 3, currency: 'divine' }]))
    const estimate = await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi)
    expect(estimate?.medianPrimary).toBe(2)
    expect(estimate?.estimatePrimary).toBe(2)
  })

  it('samples up to 20 listings in two fetches and averages the middle 50%', async () => {
    const ids = Array.from({ length: 25 }, (_, i) => `id${i}`)
    const prices = [1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 50, 60, 70, 80, 90]
    fetchMock
      .mockResolvedValueOnce(searchResponse(ids))
      .mockResolvedValueOnce(fetchResponse(prices.slice(0, 10).map(amount => ({ amount, currency: 'divine' }))))
      .mockResolvedValueOnce(fetchResponse(prices.slice(10).map(amount => ({ amount, currency: 'divine' }))))
    const estimate = await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi)

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(String(fetchMock.mock.calls[1]![0])).toContain(`/fetch/${ids.slice(0, 10).join(',')}?`)
    expect(String(fetchMock.mock.calls[2]![0])).toContain(`/fetch/${ids.slice(10, 20).join(',')}?`)
    expect(estimate).toMatchObject({ sampleCount: 20, minPrimary: 1, medianPrimary: 2.5, estimatePrimary: 2.5, method: 'trimmed' })
  })

  it('respects sample size and price method options', async () => {
    const ids = Array.from({ length: 25 }, (_, i) => `id${i}`)
    fetchMock
      .mockResolvedValueOnce(searchResponse(ids))
      .mockResolvedValueOnce(fetchResponse([1, 2, 3, 4, 50].map(amount => ({ amount, currency: 'divine' }))))
    const estimate = await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES, { maxListings: 5, method: 'min' }), vi)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[1]![0])).toContain(`/fetch/${ids.slice(0, 5).join(',')}?`)
    expect(estimate).toMatchObject({ estimatePrimary: 1, medianPrimary: 3, method: 'min' })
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

  it('reports default rules until the first response and the announced rules afterwards', async () => {
    expect(readTradeRateLimits().rules).toEqual([
      { kind: 'search', maxHits: 10, periodMs: 60_000, used: 0, fromServer: false },
      { kind: 'fetch', maxHits: 12, periodMs: 12_000, used: 0, fromServer: false }
    ])
    fetchMock.mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '30', 'x-rate-limit-ip': '5:10:60,15:60:120' } }))
    await settleWithTimers(getTradePriceEstimate('L', PARAMS, CURRENCY_VALUES), vi).catch(() => undefined)

    const status = readTradeRateLimits()
    expect(status.rules.filter(rule => rule.kind === 'search')).toEqual([
      { kind: 'search', maxHits: 5, periodMs: 10_000, used: 1, fromServer: true },
      { kind: 'search', maxHits: 15, periodMs: 60_000, used: 1, fromServer: true }
    ])
    expect(status.cooldownUntil).toBeGreaterThan(Date.now() + 29_000)
    expect(status.cooldownUntil).toBeLessThanOrEqual(Date.now() + 30_000)
    expect(status.lastRequestAt).not.toBeNull()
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

describe('estimateTradePrice', () => {
  it('applies the selected method', async () => {
    const { estimateTradePrice } = await import('~~/server/utils/tradeApi')
    const values = [9, 1, 2, 3, 4, 100, 5, 6]
    expect(estimateTradePrice(values, 'min')).toBe(1)
    expect(estimateTradePrice(values, 'median')).toBe(4.5)
    expect(estimateTradePrice(values, 'trimmed')).toBe(4.5)
  })
})

describe('interquartileMean', () => {
  it('falls back to the median for fewer than four values', async () => {
    const { interquartileMean } = await import('~~/server/utils/tradeApi')
    expect(interquartileMean([5, 1, 3])).toBe(3)
    expect(interquartileMean([4, 2])).toBe(3)
  })

  it('drops the lowest and highest quarter before averaging', async () => {
    const { interquartileMean } = await import('~~/server/utils/tradeApi')
    expect(interquartileMean([1, 1, 1, 2, 5, 5, 5, 5, 5, 100])).toBeCloseTo(23 / 6)
    expect(interquartileMean([0.01, 1, 1, 2, 5, 5, 5, 5])).toBe(3.25)
  })
})
