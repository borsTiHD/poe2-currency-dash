import type { TradeSearchQuote, TradeSearchResponse } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_IDS } from '~~/shared/utils/typicalCurrencies'
import { buildTradeSearchUrl, getTradePriceEstimate, TradeApiError, TradeRateLimitError } from '~~/server/utils/tradeApi'
import type { TradeQueryParams } from '~~/shared/utils/tradeQuery'
import { resolveTradeEnabled, resolveTradeMinListingAgeSeconds, resolveTradePriceMethod, resolveTradePriceSampleSize, resolveTradeSearchEnabled } from '~~/server/utils/tradeConfig'
import { resolveClientIp } from '~~/server/utils/trustProxy'
import { acquireTradeSearchSlot } from '~~/server/utils/tradeSearchLimiter'
import { incCounter } from '~~/server/utils/metrics'
import { readTradeCurrencyContext } from '~~/server/utils/tradeRates'
import { serverLog } from '~~/server/utils/serverLog'
import { assertKnownLeague } from '~~/server/utils/leagues'
import { resolveTradeSearchLimits } from '~~/server/utils/limits'

interface CachedSearch {
  quote: TradeSearchQuote | null
  message?: string
  expiresAt: number
}

const searchCache = new Map<string, CachedSearch>()

function storeSearch(key: string, value: CachedSearch) {
  const now = Date.now()
  const maxEntries = resolveTradeSearchLimits().cacheMaxEntries
  if (searchCache.size >= maxEntries) {
    for (const [entryKey, entry] of searchCache) {
      if (entry.expiresAt <= now) searchCache.delete(entryKey)
    }
    while (searchCache.size >= maxEntries) {
      const oldest = searchCache.keys().next().value
      if (oldest === undefined) break
      searchCache.delete(oldest)
    }
  }
  searchCache.set(key, value)
}

function parseOptionalInt(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return undefined
  return Math.min(max, Math.max(min, Math.floor(parsed)))
}

function parseOptionalText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim().slice(0, 120)
  return trimmed || undefined
}

function parseRarity(value: unknown): TradeQueryParams['rarity'] {
  if (typeof value !== 'string') return 'normal'
  const normalized = value.trim().toLowerCase()
  if (['normal', 'magic', 'rare', 'unique', 'any'].includes(normalized)) return normalized as TradeQueryParams['rarity']
  throw createError({ statusCode: 400, statusMessage: 'Invalid rarity. Use normal, magic, rare, unique, or any.' })
}

function parseOptionalBoolean(value: unknown): boolean | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const normalized = value.trim().toLowerCase()
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true
  if (['false', '0', 'no', 'off'].includes(normalized)) return false
  return undefined
}

export default defineEventHandler(async (event): Promise<TradeSearchResponse> => {
  const query = getQuery(event)
  const league = typeof query.league === 'string' ? query.league.trim() : ''
  if (!league) throw createError({ statusCode: 400, statusMessage: 'Missing required query parameter: league' })
  if (!resolveTradeEnabled()) throw createError({ statusCode: 403, statusMessage: 'Trade integration is disabled' })
  if (!resolveTradeSearchEnabled()) throw createError({ statusCode: 403, statusMessage: 'Trade search is disabled' })
  await assertKnownLeague(league)

  const baseType = parseOptionalText(query.baseType)
  const name = parseOptionalText(query.name)
  if (!baseType && !name) {
    throw createError({ statusCode: 400, statusMessage: 'Enter at least a base type or an item name.' })
  }
  const rarity = parseRarity(query.rarity)
  const minItemLevel = parseOptionalInt(query.minItemLevel, 0, 100)
  const maxItemLevel = parseOptionalInt(query.maxItemLevel, 0, 100)
  const minQuality = parseOptionalInt(query.minQuality, 0, 100)
  const corrupted = parseOptionalBoolean(query.corrupted)
  const params: TradeQueryParams = {
    baseType,
    name,
    rarity,
    minItemLevel,
    maxItemLevel,
    minQuality,
    corrupted,
    instantBuyout: true,
    onlineOnly: true
  }

  const fallbackTradeUrl = buildTradeSearchUrl(league, params)
  const cacheKey = JSON.stringify({ league: league.toLowerCase(), params, sampleSize: resolveTradePriceSampleSize(), method: resolveTradePriceMethod(), minListingAgeSeconds: resolveTradeMinListingAgeSeconds() })
  const now = Date.now()
  const cached = searchCache.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    incCounter('poe2_dash_trade_searches_total', { result: 'cached' })
    serverLog.debug('[api] trade search cache hit', {
      league,
      baseType,
      name,
      expiresInMs: cached.expiresAt - now
    })
    return {
      league,
      query: { baseType, name, rarity, minItemLevel, minQuality },
      quote: cached.quote ? { ...cached.quote, cached: true } : null,
      tradeUrl: cached.quote?.tradeUrl ?? fallbackTradeUrl,
      message: cached.message
    }
  }
  if (cached) searchCache.delete(cacheKey)
  const searchStartedAt = Date.now()
  serverLog.debug('[api] trade search cache miss, querying trade API', { league, baseType, name, rarity })

  const slot = acquireTradeSearchSlot(resolveClientIp(event), now)
  if (!slot.ok) {
    incCounter('poe2_dash_trade_searches_total', { result: `rejected_${slot.reason}` })
    const waitSeconds = Math.max(1, Math.ceil(slot.retryAfterMs / 1000))
    setResponseHeader(event, 'Retry-After', waitSeconds)
    throw createError({
      statusCode: slot.reason === 'cooldown' ? 429 : 503,
      statusMessage: slot.reason === 'cooldown'
        ? `Please wait ${waitSeconds}s before starting another trade search.`
        : `Trade search is busy. Please try again in ${waitSeconds}s.`,
      data: { tradeUrl: fallbackTradeUrl }
    })
  }

  try {
    const currencyContext = await readTradeCurrencyContext(league, { ensure: true })
    const estimate = await getTradePriceEstimate(
      league,
      params,
      currencyContext.currencyValues,
      { maxListings: resolveTradePriceSampleSize(), method: resolveTradePriceMethod(), minListingAgeMs: resolveTradeMinListingAgeSeconds() * 1000, maxWaitMs: 8_000 }
    )
    if (!estimate) {
      serverLog.debug('[api] trade search returned no listings', {
        league,
        baseType,
        name,
        durationMs: Date.now() - searchStartedAt
      })
      const result: CachedSearch = { quote: null, message: 'No matching listings found.', expiresAt: Date.now() + resolveTradeSearchLimits().emptyCacheMs }
      storeSearch(cacheKey, result)
      incCounter('poe2_dash_trade_searches_total', { result: 'empty' })
      return {
        league,
        query: { baseType, name, rarity, minItemLevel, minQuality },
        quote: null,
        tradeUrl: fallbackTradeUrl,
        message: result.message
      }
    }

    const prices: Record<string, number> = {}
    for (const id of TYPICAL_CURRENCY_IDS) {
      const targetValue = currencyContext.typicalPrimaryValues[id]
      if (typeof targetValue !== 'number' || !Number.isFinite(targetValue) || targetValue <= 0) continue
      prices[id] = estimate.estimatePrimary / targetValue
    }
    const quote: TradeSearchQuote = {
      primary: currencyContext.primary,
      estimate: estimate.estimatePrimary,
      method: estimate.method,
      median: estimate.medianPrimary,
      min: estimate.minPrimary,
      prices,
      listingCount: estimate.totalMatches,
      sampleCount: estimate.sampleCount,
      totalMatches: estimate.totalMatches,
      fetchedAt: estimate.fetchedAt,
      tradeUrl: estimate.tradeUrl,
      icon: estimate.icon,
      cached: false
    }
    incCounter('poe2_dash_trade_searches_total', { result: 'ok' })
    const result: CachedSearch = { quote, expiresAt: Date.now() + resolveTradeSearchLimits().cacheMs }
    storeSearch(cacheKey, result)
    serverLog.debug('[api] trade search quote fetched', {
      league,
      baseType,
      name,
      sampleCount: quote.sampleCount,
      totalMatches: quote.totalMatches,
      durationMs: Date.now() - searchStartedAt
    })
    return {
      league,
      query: { baseType, name, rarity, minItemLevel, minQuality },
      quote,
      tradeUrl: quote.tradeUrl || fallbackTradeUrl
    }
  } catch (err) {
    incCounter('poe2_dash_trade_searches_total', { result: err instanceof TradeRateLimitError ? 'rate_limited' : 'error' })
    if (err instanceof TradeRateLimitError) {
      const retrySeconds = Math.max(1, Math.ceil(err.retryAfterMs / 1000))
      setResponseHeader(event, 'Retry-After', retrySeconds)
      throw createError({
        statusCode: err.budgetExceeded ? 503 : 429,
        statusMessage: err.message,
        data: { tradeUrl: fallbackTradeUrl }
      })
    }
    if (err instanceof TradeApiError) {
      throw createError({ statusCode: err.statusCode, statusMessage: err.message, data: { tradeUrl: fallbackTradeUrl } })
    }
    throw err
  } finally {
    slot.release()
  }
})
