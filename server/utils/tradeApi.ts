import { gzipSync } from 'node:zlib'
import { incCounter, readCounterTotal } from '~~/server/utils/metrics'
import { recordRateLimitActivity } from '~~/server/utils/rateLimitActivity'
import type { TradeRateLimitRule } from '~~/shared/types/poe'
import { resolveTradeUserAgent } from '~~/server/utils/tradeConfig'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveTradeApiLimits } from '~~/server/utils/limits'
import { buildTradeSearchBody, type TradeQueryParams } from '~~/shared/utils/tradeQuery'
import {
  DEFAULT_TRADE_PRICE_METHOD,
  DEFAULT_TRADE_PRICE_SAMPLE_SIZE,
  MAX_TRADE_PRICE_SAMPLE_SIZE,
  TRADE_ESTIMATE_TRIM_FRACTION,
  type TradePriceMethod
} from '~~/shared/types/constants'

const BASE_URL = 'https://www.pathofexile.com/api/trade2'
const REALM = 'poe2'

export type TradeRequestKind = 'search' | 'fetch'

export interface TradeListingPrice {
  amount: number
  currency: string
}

export interface TradePriceEstimate {
  estimatePrimary: number
  method: TradePriceMethod
  medianPrimary: number
  minPrimary: number
  sampleCount: number
  skippedRecentCount: number
  totalMatches: number
  searchId: string
  tradeUrl: string
  fetchedAt: number
  icon?: string
  listings: Array<TradeListingPrice & { primaryValue: number }>
}

export class TradeApiError extends Error {
  statusCode: number

  constructor(message: string, statusCode = 502) {
    super(message)
    this.name = 'TradeApiError'
    this.statusCode = statusCode
  }
}

export class TradeRateLimitError extends Error {
  retryAfterMs: number
  budgetExceeded: boolean

  constructor(message: string, retryAfterMs: number, budgetExceeded = false) {
    super(message)
    this.name = 'TradeRateLimitError'
    this.retryAfterMs = retryAfterMs
    this.budgetExceeded = budgetExceeded
  }
}

interface RateRule {
  maxHits: number
  periodMs: number
  timeoutMs: number
}

interface RateState {
  rules: RateRule[]
  hits: number[]
  fromServer: boolean
}

const DEFAULT_RULES: Record<TradeRequestKind, RateRule[]> = {
  search: [{ maxHits: 10, periodMs: 60_000, timeoutMs: 60_000 }],
  fetch: [{ maxHits: 12, periodMs: 12_000, timeoutMs: 60_000 }]
}

const rateStates = new Map<TradeRequestKind, RateState>()
let queueTail: Promise<unknown> = Promise.resolve()
let lastRequestAt = 0
let cooldownUntil = 0

interface TradeSearchHttpResponse {
  id?: string
  result?: string[]
  total?: number
  inexact?: boolean
  error?: { code?: number, message?: string }
}

interface TradeFetchHttpResponse {
  result?: Array<{
    listing?: {
      indexed?: string
      price?: {
        amount?: number
        currency?: string
      }
    }
    item?: {
      icon?: string
    }
  } | null>
}

const TRADE_FETCH_CHUNK_SIZE = 10
const TRADE_ICON_HOSTS = new Set(['web.poecdn.com'])

export function normalizeTradeIcon(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || !TRADE_ICON_HOSTS.has(url.hostname)) return undefined
    return url.toString()
  } catch {
    return undefined
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, Math.max(0, ms)))
}

function getState(kind: TradeRequestKind): RateState {
  let state = rateStates.get(kind)
  if (!state) {
    state = { rules: [...DEFAULT_RULES[kind]], hits: [], fromServer: false }
    rateStates.set(kind, state)
  }
  return state
}

function parseLimitRules(header: string | null): RateRule[] {
  if (!header) return []
  const rules: RateRule[] = []
  for (const part of header.split(',')) {
    const segments = part.trim().split(':').map(Number)
    const hitsRaw = segments[0] ?? Number.NaN
    const periodRaw = segments[1] ?? Number.NaN
    const timeoutRaw = segments[2] ?? 0
    if (!Number.isFinite(hitsRaw) || !Number.isFinite(periodRaw) || hitsRaw <= 0 || periodRaw <= 0) continue
    rules.push({
      maxHits: Math.floor(hitsRaw),
      periodMs: Math.floor(periodRaw) * 1000,
      timeoutMs: Number.isFinite(timeoutRaw) ? Math.max(0, Math.floor(timeoutRaw) * 1000) : 0
    })
  }
  return rules
}

function parseRetryAfter(value: string | null, now: number): number {
  if (!value) return 5_000
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.max(0, seconds * 1000)
  const date = Date.parse(value)
  if (Number.isFinite(date)) return Math.max(0, date - now)
  return 5_000
}

function parseRestrictionSeconds(header: string | null): number {
  if (!header) return 0
  let maxSeconds = 0
  for (const part of header.split(',')) {
    const segments = part.trim().split(':').map(Number)
    const restricted = segments[2] ?? 0
    if (Number.isFinite(restricted) && restricted > maxSeconds) maxSeconds = restricted
  }
  return maxSeconds
}

function pruneHits(state: RateState, now: number) {
  const maxPeriod = Math.max(60_000, ...state.rules.map(rule => rule.periodMs))
  state.hits = state.hits.filter(t => now - t < maxPeriod)
}

function waitForSlot(kind: TradeRequestKind, state: RateState, now: number): number {
  pruneHits(state, now)
  let wait = Math.max(0, cooldownUntil - now, lastRequestAt + resolveTradeApiLimits().requestSpacingMs - now)
  for (const rule of state.rules) {
    const hitsInPeriod = state.hits.filter(t => now - t < rule.periodMs)
    if (hitsInPeriod.length >= rule.maxHits) {
      const oldest = hitsInPeriod[hitsInPeriod.length - rule.maxHits]
      if (oldest !== undefined) {
        wait = Math.max(wait, oldest + rule.periodMs - now)
      }
    }
  }
  return wait
}

function updateRateLimitState(kind: TradeRequestKind, response: Response, now: number) {
  const state = getState(kind)
  const rules = parseLimitRules(
    response.headers.get('x-rate-limit-ip')
    ?? response.headers.get('x-rate-limit-account')
    ?? response.headers.get('x-rate-limit-client')
  )
  if (rules.length) {
    state.rules = rules
    state.fromServer = true
  }
  const restriction = parseRestrictionSeconds(
    response.headers.get('x-rate-limit-ip-state')
    ?? response.headers.get('x-rate-limit-account-state')
    ?? response.headers.get('x-rate-limit-client-state')
  )
  if (restriction > 0) cooldownUntil = Math.max(cooldownUntil, now + restriction * 1000)
  if (response.status === 429) {
    const retryAfterMs = parseRetryAfter(response.headers.get('retry-after'), now)
    cooldownUntil = Math.max(cooldownUntil, now + retryAfterMs)
  }
}

function scheduleTradeRequest<T>(task: () => Promise<T>): Promise<T> {
  const run = queueTail.then(task, task)
  queueTail = run.then(() => undefined, () => undefined)
  return run
}

async function tradeRequestJson<T>(
  kind: TradeRequestKind,
  url: string,
  init: RequestInit,
  maxWaitMs?: number
): Promise<T> {
  return scheduleTradeRequest(async () => {
    const state = getState(kind)
    while (true) {
      const now = Date.now()
      const wait = waitForSlot(kind, state, now)
      if (wait > 0) {
        if (maxWaitMs !== undefined && wait > maxWaitMs) {
          serverLog.warn(`[trade] ${kind} request budget busy, waiting ${Math.ceil(wait / 1000)}s exceeds limit ${Math.ceil(maxWaitMs / 1000)}s`)
          incCounter('poe2_dash_trade_requests_total', { kind, result: 'budget_busy' })
          throw new TradeRateLimitError(`Trade API budget busy; retry in ${Math.ceil(wait / 1000)}s`, wait, true)
        }
        serverLog.debug(`[trade] waiting ${Math.ceil(wait)}ms before ${kind} request`)
        await sleep(wait)
        continue
      }
      break
    }
    const requestNow = Date.now()
    state.hits.push(requestNow)
    lastRequestAt = requestNow
    serverLog.debug(`[trade] ${kind} request ${init.method ?? 'GET'} ${url}`)
    let response: Response
    try {
      response = await fetch(url, {
        ...init,
        redirect: 'follow',
        headers: {
          'Accept': 'application/json',
          'User-Agent': resolveTradeUserAgent(),
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
          ...(init.headers ?? {})
        },
        signal: AbortSignal.timeout(resolveTradeApiLimits().requestTimeoutMs)
      })
    } catch (err) {
      serverLog.warn(`[trade] ${kind} request failed after ${Date.now() - requestNow}ms`, err)
      incCounter('poe2_dash_trade_requests_total', { kind, result: 'error' })
      recordRateLimitActivity('trade')
      throw err
    }
    const responseNow = Date.now()
    serverLog.debug(`[trade] ${kind} response ${response.status} in ${responseNow - requestNow}ms`)
    updateRateLimitState(kind, response, responseNow)
    incCounter('poe2_dash_trade_requests_total', { kind, result: response.status === 429 ? '429' : `${Math.floor(response.status / 100)}xx` })
    recordRateLimitActivity('trade')
    if (response.status === 429) {
      recordRateLimitActivity('rateLimited')
      const retryAfterMs = parseRetryAfter(response.headers.get('retry-after'), responseNow)
      serverLog.warn(`[trade] ${kind} rate limited, retry in ${Math.ceil(retryAfterMs / 1000)}s`)
      throw new TradeRateLimitError(`Trade API rate limit reached; retry in ${Math.ceil(retryAfterMs / 1000)}s`, retryAfterMs, false)
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      const message = formatTradeErrorMessage(text, response.status)
      serverLog.warn(`[trade] ${kind} request failed with HTTP ${response.status}`, { message })
      throw new TradeApiError(message, response.status === 400 ? 400 : 502)
    }
    return await response.json() as T
  })
}

export function formatTradeErrorMessage(body: string, status: number): string {
  const trimmed = body.trim()
  if (!trimmed) return `Trade API request failed with HTTP ${status}`
  try {
    const parsed = JSON.parse(trimmed) as { error?: { message?: string }, message?: string }
    const jsonMessage = parsed.error?.message ?? parsed.message
    if (typeof jsonMessage === 'string' && jsonMessage.trim()) return jsonMessage.trim()
  } catch {
    // not JSON
  }
  if (/<[a-z][\s\S]*>/i.test(trimmed)) {
    const titleMatch = trimmed.match(/<title[^>]*>([^<]*)<\/title>/i)
      ?? trimmed.match(/<h1[^>]*>([^<]*)<\/h1>/i)
    const title = titleMatch?.[1]?.replace(/\s+/g, ' ').trim()
    if (title) {
      return title.toLowerCase().startsWith(String(status).toLowerCase())
        ? `Trade API request failed: ${title}`
        : `Trade API request failed with HTTP ${status}: ${title}`
    }
    return `Trade API request failed with HTTP ${status} (HTML error response from proxy)`
  }
  return trimmed.replace(/\s+/g, ' ').slice(0, 300)
}

export function buildTradeSearchUrl(league: string, params: TradeQueryParams): string {
  const body = buildTradeSearchBody(params)
  const compressed = gzipSync(Buffer.from(JSON.stringify(body.query), 'utf8')).toString('base64url')
  return `https://www.pathofexile.com/trade2/search/${REALM}/${encodeURIComponent(league)}/${compressed}`
}

async function searchTrade(
  league: string,
  params: TradeQueryParams,
  maxWaitMs?: number
): Promise<TradeSearchHttpResponse> {
  const url = `${BASE_URL}/search/${REALM}/${encodeURIComponent(league)}`
  return tradeRequestJson<TradeSearchHttpResponse>(
    'search',
    url,
    { method: 'POST', body: JSON.stringify(buildTradeSearchBody(params)) },
    maxWaitMs
  )
}

async function fetchTradeListings(
  hashes: string[],
  queryId: string,
  maxWaitMs?: number
): Promise<TradeFetchHttpResponse> {
  const url = `${BASE_URL}/fetch/${hashes.join(',')}?query=${encodeURIComponent(queryId)}&realm=${REALM}`
  return tradeRequestJson<TradeFetchHttpResponse>('fetch', url, { method: 'GET' }, maxWaitMs)
}

/** True when a listing was indexed less than `minAgeMs` ago (fresh underpriced listings are usually bought instantly). */
export function isRecentListing(indexed: unknown, now: number, minAgeMs: number): boolean {
  if (typeof indexed !== 'string' || !indexed) return false
  const indexedAt = Date.parse(indexed)
  if (!Number.isFinite(indexedAt)) return false
  return now - indexedAt < minAgeMs
}

export function medianOf(sorted: number[]): number {
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1]! + sorted[middle]!) / 2
    : sorted[middle]!
}

export function interquartileMean(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  if (sorted.length < 4) return medianOf(sorted)
  const trim = Math.floor(sorted.length * TRADE_ESTIMATE_TRIM_FRACTION)
  const kept = sorted.slice(trim, sorted.length - trim)
  return kept.reduce((sum, value) => sum + value, 0) / kept.length
}

export function estimateTradePrice(values: number[], method: TradePriceMethod): number {
  const sorted = [...values].sort((a, b) => a - b)
  if (method === 'min') return sorted[0]!
  if (method === 'median') return medianOf(sorted)
  return interquartileMean(sorted)
}

export async function getTradePriceEstimate(
  league: string,
  params: TradeQueryParams,
  currencyValues: Record<string, number>,
  options: { maxListings?: number, maxWaitMs?: number, method?: TradePriceMethod, minListingAgeMs?: number, now?: number } = {}
): Promise<TradePriceEstimate | null> {
  const maxListings = Math.max(1, Math.min(MAX_TRADE_PRICE_SAMPLE_SIZE, options.maxListings ?? DEFAULT_TRADE_PRICE_SAMPLE_SIZE))
  const method = options.method ?? DEFAULT_TRADE_PRICE_METHOD
  const search = await searchTrade(league, params, options.maxWaitMs)
  if (search.error) {
    throw new TradeApiError(search.error.message ?? 'Trade search failed', 400)
  }
  const searchId = search.id
  const resultIds = Array.isArray(search.result)
    ? search.result.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : []
  if (!searchId || !resultIds.length) return null

  const minListingAgeMs = Math.max(0, options.minListingAgeMs ?? 0)
  const maxFetchIds = Math.min(resultIds.length, maxListings + (minListingAgeMs > 0 ? TRADE_FETCH_CHUNK_SIZE : 0))
  const listings: Array<TradeListingPrice & { primaryValue: number }> = []
  let icon: string | undefined
  let skippedRecentCount = 0
  for (let offset = 0; offset < maxFetchIds && listings.length < maxListings; offset += TRADE_FETCH_CHUNK_SIZE) {
    const chunk = resultIds.slice(offset, Math.min(offset + TRADE_FETCH_CHUNK_SIZE, maxFetchIds))
    const fetched = await fetchTradeListings(chunk, searchId, options.maxWaitMs)
    const now = options.now ?? Date.now()
    for (const entry of fetched.result ?? []) {
      if (!entry || listings.length >= maxListings) continue
      icon ??= normalizeTradeIcon(entry.item?.icon)
      if (minListingAgeMs > 0 && isRecentListing(entry.listing?.indexed, now, minListingAgeMs)) {
        skippedRecentCount += 1
        continue
      }
      const price = entry.listing?.price
      const amount = typeof price?.amount === 'number' ? price.amount : Number(price?.amount)
      const currency = typeof price?.currency === 'string' ? price.currency.toLowerCase() : ''
      if (!Number.isFinite(amount) || amount <= 0 || !currency) continue
      const unitValue = currencyValues[currency]
      if (typeof unitValue !== 'number' || !Number.isFinite(unitValue) || unitValue <= 0) continue
      const primaryValue = amount * unitValue
      if (!Number.isFinite(primaryValue) || primaryValue <= 0) continue
      listings.push({ amount, currency, primaryValue })
    }
  }
  if (skippedRecentCount > 0) serverLog.debug(`[trade] skipped ${skippedRecentCount} listings indexed within ${Math.round(minListingAgeMs / 1000)}s`)
  if (!listings.length) return null

  const sorted = listings.map(l => l.primaryValue).sort((a, b) => a - b)
  const totalMatches = typeof search.total === 'number' && Number.isFinite(search.total) ? search.total : resultIds.length
  return {
    estimatePrimary: estimateTradePrice(sorted, method),
    method,
    medianPrimary: medianOf(sorted),
    minPrimary: sorted[0]!,
    sampleCount: listings.length,
    skippedRecentCount,
    totalMatches,
    searchId,
    tradeUrl: `https://www.pathofexile.com/trade2/search/${REALM}/${encodeURIComponent(league)}/${searchId}`,
    fetchedAt: Date.now(),
    icon,
    listings
  }
}

/** Remaining GGG Trade cooldown (restriction/429) for /metrics. */
export function readTradeCooldownRemainingMs(now = Date.now()): number {
  return Math.max(0, cooldownUntil - now)
}

/** GGG Trade limiter state for the server info page: rules (from response headers once seen) with hits in their period. */
export function readTradeRateLimits(now = Date.now()): {
  cooldownUntil: number | null
  lastRequestAt: number | null
  spacingMs: number
  rules: TradeRateLimitRule[]
  totals: { requests: number, rateLimited: number }
} {
  const rules: TradeRateLimitRule[] = []
  for (const kind of ['search', 'fetch'] as const) {
    const state = rateStates.get(kind)
    const hits = state?.hits ?? []
    for (const rule of state?.rules ?? DEFAULT_RULES[kind]) {
      rules.push({ kind, maxHits: rule.maxHits, periodMs: rule.periodMs, used: hits.filter(t => now - t < rule.periodMs).length, fromServer: state?.fromServer ?? false })
    }
  }
  const requests = readCounterTotal('poe2_dash_trade_requests_total')
  return {
    cooldownUntil: cooldownUntil > now ? cooldownUntil : null,
    lastRequestAt: lastRequestAt || null,
    spacingMs: resolveTradeApiLimits().requestSpacingMs,
    rules,
    totals: {
      requests: requests - readCounterTotal('poe2_dash_trade_requests_total', { result: 'budget_busy' }),
      rateLimited: readCounterTotal('poe2_dash_trade_requests_total', { result: '429' })
    }
  }
}

export function resetTradeRateLimiterForTests() {
  rateStates.clear()
  queueTail = Promise.resolve()
  lastRequestAt = 0
  cooldownUntil = 0
}
