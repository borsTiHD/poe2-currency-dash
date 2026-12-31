import { fetchUpstreamJson } from '~~/server/utils/upstreamFetch'
import { resolveAppUserAgent } from '~~/server/utils/userAgent'
import { resolveGggExchangeLimits } from '~~/server/utils/limits'
import { parseBoolean } from '~~/server/utils/parseBoolean'
import { serverLog } from '~~/server/utils/serverLog'
import { GGG_REFERENCE_ITEM_IDS } from '~~/shared/utils/gggItems'
import type { GggExchangePairsMode } from '~~/shared/types/poe'

export const GGG_EXCHANGE_TASK = 'snapshot:ggg-exchange'
export const GGG_EXCHANGE_BASE_URL = 'https://web.poecdn.com/api/currency-exchange/poe2'
/** First hour of the PoE2 exchange stream (2024-12-06 20:00 UTC, PoE2 Early Access launch). */
export const GGG_EXCHANGE_FIRST_HOUR = 1733515200
export const GGG_EXCHANGE_PAIRS_MODES: GggExchangePairsMode[] = ['reference', 'traded', 'all']
/** Field order of a stored pair row after the two item indexes. */
export const GGG_PAIR_VALUE_FIELDS = [
  'volumeA',
  'volumeB',
  'lowestRatioA',
  'lowestRatioB',
  'highestRatioA',
  'highestRatioB',
  'lowestStockA',
  'lowestStockB',
  'highestStockA',
  'highestStockB'
] as const

const HOUR_SECONDS = 3600
const REFERENCE_IDS = new Set<string>(Object.values(GGG_REFERENCE_ITEM_IDS))
const warned = new Set<string>()

export interface GggPairRow {
  a: string
  b: string
  values: number[]
}

export interface GggExchangeHourResponse {
  nextChangeId: number | null
  markets: unknown[]
}

export function resolveGggExchangeEnabled(): boolean {
  return parseBoolean(useRuntimeConfig().gggExchange?.enabled, true)
}

export function resolveGggExchangeBackfill(): boolean {
  return parseBoolean(useRuntimeConfig().gggExchange?.backfill, true)
}

export function resolveGggExchangePairsMode(): GggExchangePairsMode {
  const raw: unknown = useRuntimeConfig().gggExchange?.pairs
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (!value) return 'reference'
  if ((GGG_EXCHANGE_PAIRS_MODES as string[]).includes(value)) return value as GggExchangePairsMode
  if (!warned.has(value)) {
    warned.add(value)
    serverLog.warn(`[ggg-exchange] invalid POE2_GGG_EXCHANGE_PAIRS "${String(raw)}", using reference`)
  }
  return 'reference'
}

/** Newest hour (unix seconds, hour start) that is complete and published, never the running hour. */
export function lastCompletedGggHour(nowMs: number, availabilityDelayMs = resolveGggExchangeLimits().availabilityDelayMs): number {
  return Math.floor((nowMs - availabilityDelayMs) / 3_600_000) * HOUR_SECONDS - HOUR_SECONDS
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function side(record: unknown, a: string, b: string): [number, number] {
  const values = record && typeof record === 'object' ? record as Record<string, unknown> : {}
  return [count(values[a]), count(values[b])]
}

export function keepGggPair(row: GggPairRow, mode: GggExchangePairsMode): boolean {
  if (mode === 'all') return true
  const traded = (row.values[0] ?? 0) > 0 && (row.values[1] ?? 0) > 0
  if (!traded) return false
  return mode === 'traded' || REFERENCE_IDS.has(row.a) || REFERENCE_IDS.has(row.b)
}

/** Groups the markets of one exchange hour by league, limited to `leagues` and filtered by the pairs mode. */
export function extractGggLeaguePairs(markets: unknown[], leagues: Iterable<string>, mode: GggExchangePairsMode): Map<string, GggPairRow[]> {
  const wanted = new Set(leagues)
  const out = new Map<string, GggPairRow[]>()
  for (const market of markets) {
    if (!market || typeof market !== 'object') continue
    const m = market as Record<string, unknown>
    if (typeof m.league !== 'string' || !wanted.has(m.league)) continue
    const pair = m.market_pair
    if (!Array.isArray(pair) || pair.length !== 2) continue
    const [a, b] = pair
    if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) continue
    const row: GggPairRow = {
      a,
      b,
      values: [
        ...side(m.volume_traded, a, b),
        ...side(m.lowest_ratio, a, b),
        ...side(m.highest_ratio, a, b),
        ...side(m.lowest_stock, a, b),
        ...side(m.highest_stock, a, b)
      ]
    }
    if (!keepGggPair(row, mode)) continue
    const rows = out.get(m.league) ?? []
    rows.push(row)
    out.set(m.league, rows)
  }
  return out
}

export function gggMarketsHaveLeague(markets: unknown[], league: string): boolean {
  return markets.some(market => !!market && typeof market === 'object' && (market as Record<string, unknown>).league === league)
}

/** Loads one completed exchange hour (all leagues of realm poe2) from the public GGG CDN endpoint. */
export async function fetchGggExchangeHour(hour: number): Promise<GggExchangeHourResponse> {
  const limits = resolveGggExchangeLimits()
  const data = await fetchUpstreamJson<{ next_change_id?: unknown, markets?: unknown }>(`${GGG_EXCHANGE_BASE_URL}/${hour}`, {
    priority: 'scheduler',
    role: 'gggExchange',
    userAgent: resolveAppUserAgent(),
    timeoutMs: limits.requestTimeoutMs
  })
  const next = Number(data?.next_change_id)
  return {
    nextChangeId: Number.isFinite(next) && next > 0 ? next : null,
    markets: Array.isArray(data?.markets) ? data.markets : []
  }
}

/**
 * First hour (unix seconds) in [from, to] whose exchange data lists `league`, by binary search
 * (a league keeps trading once it started). Null when the league is missing at `to`.
 */
export async function findGggLeagueStartHour(
  league: string,
  from: number,
  to: number,
  hasLeague: (hour: number) => Promise<boolean>
): Promise<number | null> {
  if (to < from || !await hasLeague(to)) return null
  let lo = from
  let hi = to
  if (await hasLeague(lo)) return lo
  while (hi - lo > HOUR_SECONDS) {
    const mid = Math.floor((lo + hi) / 2 / HOUR_SECONDS) * HOUR_SECONDS
    if (mid <= lo || mid >= hi) break
    if (await hasLeague(mid)) hi = mid
    else lo = mid
  }
  serverLog.debug(`[ggg-exchange] league ${league} starts at ${new Date(hi * 1000).toISOString()}`)
  return hi
}
