import type { ExchangeApiResponse, ExchangeType, MoversApiResponse } from '~~/shared/types/poe'
import { EXCHANGE_TYPES } from '~~/shared/types/constants'
import type { RangeMode } from '~~/shared/types/constants'
import {
  buildSeriesWithTargetSparkline,
  invertCurrencySeries,
  invertRateValue,
  resolveLines,
  resolveTypicalCurrencyLines,
  seriesForRange,
  toTarget,
  usesExternalSparkline,
  type ResolvedLine
} from '~/utils/rates'
import { snapshotChange } from '~/utils/movers'

export const MAX_WATCHLIST_ENTRIES = 30
export const MAX_WATCHLIST_CATEGORIES = 6

export interface WatchlistEntry {
  type: ExchangeType
  id: string
  name?: string
  image?: string
}

export type WatchlistAddResult = 'added' | 'removed' | 'limitEntries' | 'limitCategories'

export function watchlistKey(entry: Pick<WatchlistEntry, 'type' | 'id'>): string {
  return `${entry.type}:${entry.id}`
}

function isExchangeType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && (EXCHANGE_TYPES as string[]).includes(value)
}

export function parseWatchlist(raw: string | null): WatchlistEntry[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    const list = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>).entries
      : undefined
    if (!Array.isArray(list)) return []
    const out: WatchlistEntry[] = []
    const seen = new Set<string>()
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const { type, id, name, image } = item as Record<string, unknown>
      if (!isExchangeType(type) || typeof id !== 'string' || !id) continue
      const entry: WatchlistEntry = { type, id }
      if (typeof name === 'string' && name) entry.name = name
      if (typeof image === 'string' && image) entry.image = image
      const key = watchlistKey(entry)
      if (seen.has(key)) continue
      seen.add(key)
      out.push(entry)
      if (out.length >= MAX_WATCHLIST_ENTRIES) break
    }
    return out
  } catch {
    return []
  }
}

export function serializeWatchlist(entries: WatchlistEntry[]): string {
  return JSON.stringify({ entries })
}

export function watchlistTypes(entries: WatchlistEntry[]): ExchangeType[] {
  return Array.from(new Set(entries.map(entry => entry.type)))
}

/** Adds or removes an entry; adding respects the entry and category limits (category limit bounds the exchange requests per page). */
export function toggleWatchlistEntry(
  entries: WatchlistEntry[],
  entry: WatchlistEntry
): { entries: WatchlistEntry[], result: WatchlistAddResult } {
  const key = watchlistKey(entry)
  if (entries.some(item => watchlistKey(item) === key)) {
    return { entries: entries.filter(item => watchlistKey(item) !== key), result: 'removed' }
  }
  if (entries.length >= MAX_WATCHLIST_ENTRIES) return { entries, result: 'limitEntries' }
  const types = watchlistTypes(entries)
  if (!types.includes(entry.type) && types.length >= MAX_WATCHLIST_CATEGORIES) {
    return { entries, result: 'limitCategories' }
  }
  return { entries: [...entries, { ...entry }], result: 'added' }
}

export function moveWatchlistEntry(entries: WatchlistEntry[], key: string, offset: -1 | 1): WatchlistEntry[] {
  const index = entries.findIndex(entry => watchlistKey(entry) === key)
  const next = index + offset
  if (index < 0 || next < 0 || next >= entries.length) return entries
  const out = [...entries]
  const [item] = out.splice(index, 1)
  out.splice(next, 0, item!)
  return out
}

export interface WatchlistCategoryState {
  exchange?: ExchangeApiResponse
  movers?: MoversApiResponse
  loading: boolean
  error: boolean
}

export type WatchlistRowStatus = 'ok' | 'loading' | 'missing' | 'error'

export interface WatchlistRow {
  key: string
  entry: WatchlistEntry
  name: string
  image?: string
  hint?: string
  status: WatchlistRowStatus
  rate: number | null
  change?: number
  sparkline: Array<number | null>
}

export type WatchlistSort = 'custom' | 'change' | 'name'

function findTarget(lines: ResolvedLine[], typicalLines: ResolvedLine[], targetId: string): ResolvedLine | undefined {
  return lines.find(line => line.id === targetId) ?? typicalLines.find(line => line.id === targetId)
}

export function buildWatchlistRows(
  entries: WatchlistEntry[],
  categories: Partial<Record<ExchangeType, WatchlistCategoryState>>,
  options: { targetId: string, range: RangeMode, invert: boolean }
): WatchlistRow[] {
  const resolved = new Map<ExchangeType, { lines: ResolvedLine[], target?: ResolvedLine }>()
  const resolveCategory = (type: ExchangeType, exchange: ExchangeApiResponse) => {
    const cached = resolved.get(type)
    if (cached) return cached
    const lines = resolveLines(exchange)
    const value = { lines, target: findTarget(lines, resolveTypicalCurrencyLines(exchange), options.targetId) }
    resolved.set(type, value)
    return value
  }

  return entries.map((entry) => {
    const base: WatchlistRow = {
      key: watchlistKey(entry),
      entry,
      name: entry.name ?? entry.id,
      image: entry.image,
      status: 'loading',
      rate: null,
      sparkline: []
    }
    const state = categories[entry.type]
    if (!state?.exchange) {
      if (state?.error) return { ...base, status: 'error' }
      return state?.loading === false ? { ...base, status: 'missing' } : base
    }
    const { lines, target } = resolveCategory(entry.type, state.exchange)
    const line = lines.find(item => item.id === entry.id)
    if (!line) return { ...base, status: 'missing' }
    const row: WatchlistRow = { ...base, name: line.name, image: line.image ?? entry.image, hint: line.baseType, status: 'ok' }
    if (!target) return row

    const rate = toTarget(line.primaryValue, target.primaryValue)
    row.rate = options.invert ? invertRateValue(rate) : rate
    if (line.id === target.id) return row

    if (usesExternalSparkline(options.range, entry.type)) {
      const series = buildSeriesWithTargetSparkline(line, target, [], [])
      if (!series) return row
      const mini = seriesForRange(options.invert ? invertCurrencySeries(series) : series, options.range)
      row.change = mini.change
      row.sparkline = mini.sparkline
      return row
    }
    row.change = snapshotChange(state.movers, line.id, target.id, options.invert)
    return row
  })
}

export function sortWatchlistRows(rows: WatchlistRow[], sort: WatchlistSort): WatchlistRow[] {
  if (sort === 'custom') return rows
  const out = [...rows]
  if (sort === 'name') return out.sort((a, b) => a.name.localeCompare(b.name))
  return out.sort((a, b) => {
    const av = a.change ?? Number.NEGATIVE_INFINITY
    const bv = b.change ?? Number.NEGATIVE_INFINITY
    return bv - av || a.name.localeCompare(b.name)
  })
}
