import type { CurrencyPoint, ExchangeType } from '~~/shared/types/poe'
import { DEFAULT_CURRENCY_IDS, isExchangeType } from '~~/shared/types/constants'

/** Dashboard scope: one category, or a free selection over all categories. */
export const ALL_CATEGORIES = 'all'
export type DashboardScope = ExchangeType | typeof ALL_CATEGORIES

export const MAX_DASHBOARD_ITEMS = 50
/** Every category costs one exchange request; `Currency` always counts because it provides the target prices. */
export const MAX_DASHBOARD_CATEGORIES = 6

export interface DashboardItem {
  type: ExchangeType
  id: string
  name?: string
  image?: string
}

export type SelectionLimit = 'limitItems' | 'limitCategories'

export const DEFAULT_DASHBOARD_ITEMS: DashboardItem[] = DEFAULT_CURRENCY_IDS.map(id => ({ type: 'Currency', id }))
export const DEFAULT_DASHBOARD_CARDS: DashboardItem[] = ['divine', 'exalted', 'chaos'].map(id => ({ type: 'Currency', id }))

/** Stored entries, unique by id: ids are unique over all categories of the providers. */
export function parseDashboardItems(value: unknown): DashboardItem[] | undefined {
  if (!Array.isArray(value)) return undefined
  const out: DashboardItem[] = []
  const seen = new Set<string>()
  const types = new Set<ExchangeType>(['Currency'])
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const { type, id, name, image } = entry as Record<string, unknown>
    if (!isExchangeType(type)) continue
    if (typeof id !== 'string' || !id || seen.has(id) || out.length >= MAX_DASHBOARD_ITEMS) continue
    if (!types.has(type as ExchangeType) && types.size >= MAX_DASHBOARD_CATEGORIES) continue
    seen.add(id)
    types.add(type as ExchangeType)
    out.push({
      type: type as ExchangeType,
      id,
      ...(typeof name === 'string' && name ? { name } : {}),
      ...(typeof image === 'string' && image ? { image } : {})
    })
  }
  return out
}

/** Categories to load for the given lists, `Currency` first. */
export function dashboardItemTypes(...lists: DashboardItem[][]): ExchangeType[] {
  return [...new Set<ExchangeType>(['Currency', ...lists.flat().map(item => item.type)])]
}

/**
 * New list for the chosen ids. Entries that stay keep their position; ids without a known category are dropped.
 * `others` are the entries of the other list on the page, they count for the category limit.
 */
export function selectDashboardItems(
  current: DashboardItem[],
  ids: string[],
  lookup: (id: string) => DashboardItem | undefined,
  others: DashboardItem[] = []
): { items: DashboardItem[], limit?: SelectionLimit } {
  const wanted = new Set(ids)
  const items = current.filter(item => wanted.has(item.id))
  const known = new Set(items.map(item => item.id))
  const types = new Set(dashboardItemTypes(items, others))
  let limit: SelectionLimit | undefined
  for (const id of ids) {
    if (known.has(id)) continue
    const item = lookup(id)
    if (!item) continue
    if (items.length >= MAX_DASHBOARD_ITEMS) {
      limit = 'limitItems'
      break
    }
    if (!types.has(item.type) && types.size >= MAX_DASHBOARD_CATEGORIES) {
      limit = 'limitCategories'
      continue
    }
    known.add(id)
    types.add(item.type)
    items.push(item)
  }
  return { items, ...(limit ? { limit } : {}) }
}

/**
 * History as evenly spaced values over the last `hours`, the form of a provider sparkline: each value is the last
 * known price at that time, `null` before the first point. Draws items with own snapshots next to external 7 day lines.
 */
export function historyAsSparkline(points: CurrencyPoint[], count: number, hours: number, now = Date.now()): Array<number | null> {
  if (count < 2 || !points.length) return []
  const sorted = [...points].sort((a, b) => a.t - b.t)
  const start = now - hours * 3_600_000
  const step = (now - start) / (count - 1)
  const out: Array<number | null> = []
  let index = 0
  let value: number | null = null
  for (let i = 0; i < count; i++) {
    const until = start + i * step + step / 2
    while (index < sorted.length && sorted[index]!.t <= until) value = sorted[index++]!.v
    out.push(value)
  }
  return out
}

/** Provider sparkline as history points (last value now), draws fallback items next to lines from own snapshots. */
export function sparklineAsHistory(values: ReadonlyArray<number | null>, hours: number, now = Date.now()): CurrencyPoint[] {
  if (values.length < 2) return []
  const step = hours * 3_600_000 / (values.length - 1)
  return values.flatMap((v, index) => v === null ? [] : [{ t: Math.round(now - (values.length - 1 - index) * step), v }])
}

/** First items of a category: the known defaults of `Currency` that exist, else the first `count` ones. */
function firstIds(type: ExchangeType, ids: string[], currencyIds: readonly string[], count: number): string[] {
  const defaults = type === 'Currency' ? currencyIds.filter(id => ids.includes(id)) : []
  return defaults.length ? defaults : ids.slice(0, count)
}

export function defaultSelectionIds(type: ExchangeType, ids: string[]): string[] {
  return firstIds(type, ids, DEFAULT_CURRENCY_IDS, 6)
}

export function defaultCardIds(type: ExchangeType, ids: string[]): string[] {
  return firstIds(type, ids, DEFAULT_DASHBOARD_CARDS.map(item => item.id), 3)
}

/**
 * What a stored selection has to change to: the defaults on the first visit or when none of its items is left, else
 * the items that still exist. Null when it can stay, also when it was emptied on purpose.
 */
export function availableSelection(stored: string[] | undefined, available: string[], defaults: () => string[]): string[] | null {
  if (stored === undefined) return defaults()
  const known = new Set(available)
  const left = stored.filter(id => known.has(id))
  if (left.length === stored.length) return null
  return left.length ? left : defaults()
}
