import type { ExchangeType } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, isChangeRangeMode, type ChangeRangeMode } from '~~/shared/types/constants'
import {
  MAX_WATCHLIST_CATEGORIES,
  MAX_WATCHLIST_ENTRIES,
  watchlistKey,
  type WatchlistEntry
} from '~/utils/watchlist'

export const MINI_DEFAULT_RANGE: ChangeRangeMode = '7d'
export const MINI_MIN_REFRESH_MS = 60_000
const MAX_PARAM_LENGTH = 200

export type MiniSource = 'items' | 'watchlist'

export interface MiniViewOptions {
  source: MiniSource
  items: WatchlistEntry[]
  league?: string
  target?: string
  range: ChangeRangeMode
  invert: boolean
  transparent: boolean
}

export interface MiniLinkOptions {
  items?: Array<Pick<WatchlistEntry, 'type' | 'id'>>
  watchlist?: boolean
  league?: string
  target?: string
  range?: ChangeRangeMode
  invert?: boolean
}

type QueryValue = string | null | undefined | Array<string | null>

function first(value: QueryValue | unknown): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  return trimmed && trimmed.length <= MAX_PARAM_LENGTH ? trimmed : undefined
}

function isFlag(value: unknown): boolean {
  const raw = first(value)?.toLowerCase()
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on'
}

function isExchangeType(value: string): value is ExchangeType {
  return (EXCHANGE_TYPES as string[]).includes(value)
}

/** Parses `Type:id,Type:id`; unknown types, duplicates and entries beyond the watchlist limits are dropped. */
export function parseMiniItems(value: unknown): WatchlistEntry[] {
  const raw = Array.isArray(value) ? value.filter(item => typeof item === 'string').join(',') : value
  if (typeof raw !== 'string' || !raw) return []
  const out: WatchlistEntry[] = []
  const seen = new Set<string>()
  const types = new Set<ExchangeType>()
  for (const part of raw.split(',')) {
    const separator = part.indexOf(':')
    if (separator <= 0) continue
    const type = part.slice(0, separator).trim()
    const id = part.slice(separator + 1).trim()
    if (!isExchangeType(type) || !id || id.length > MAX_PARAM_LENGTH) continue
    const entry: WatchlistEntry = { type, id }
    const key = watchlistKey(entry)
    if (seen.has(key)) continue
    if (!types.has(type) && types.size >= MAX_WATCHLIST_CATEGORIES) continue
    seen.add(key)
    types.add(type)
    out.push(entry)
    if (out.length >= MAX_WATCHLIST_ENTRIES) break
  }
  return out
}

export function serializeMiniItems(entries: Array<Pick<WatchlistEntry, 'type' | 'id'>>): string {
  return entries.slice(0, MAX_WATCHLIST_ENTRIES).map(entry => `${entry.type}:${entry.id}`).join(',')
}

export function parseMiniQuery(query: Record<string, unknown>): MiniViewOptions {
  const range = first(query.range)
  return {
    source: isFlag(query.watchlist) ? 'watchlist' : 'items',
    items: parseMiniItems(query.items),
    league: first(query.league),
    target: first(query.target),
    range: isChangeRangeMode(range) ? range : MINI_DEFAULT_RANGE,
    invert: isFlag(query.invert),
    transparent: first(query.bg)?.toLowerCase() === 'transparent'
  }
}

/** Query for `/mini`; `watchlist` wins over `items`, defaults (`7d`, not inverted) are left out. */
export function buildMiniQuery(options: MiniLinkOptions): Record<string, string> {
  const query: Record<string, string> = {}
  if (options.watchlist) query.watchlist = '1'
  else if (options.items?.length) query.items = serializeMiniItems(options.items)
  if (options.league) query.league = options.league
  if (options.target) query.target = options.target
  if (options.range && options.range !== MINI_DEFAULT_RANGE) query.range = options.range
  if (options.invert) query.invert = '1'
  return query
}

/** Refresh in the server's exchange cache cadence, never more often than once per minute. */
export function miniRefreshIntervalMs(cacheMinutes: number): number {
  const ms = Number.isFinite(cacheMinutes) ? cacheMinutes * 60_000 : 0
  return Math.max(MINI_MIN_REFRESH_MS, Math.round(ms))
}
