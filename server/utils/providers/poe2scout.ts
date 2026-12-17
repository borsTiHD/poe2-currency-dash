import type { ExchangeItem, ExchangeLine, ExchangeOverviewResponse, ExchangeType, PoeLeague } from '~~/shared/types/poe'
import { POE2SCOUT_CATEGORY_BY_TYPE, isUniqueItemType } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_ID_SET } from '~~/shared/utils/typicalCurrencies'
import { fetchUpstreamJson } from '~~/server/utils/upstreamFetch'
import { resolveAppUserAgent } from '~~/server/utils/userAgent'
import type { ExchangeProvider } from '~~/server/utils/providers/types'

const BASE = 'https://api.poe2scout.com'
const REALM = 'poe2'
const PER_PAGE_MAX = 250
const MAX_PAGES = 4
const DATA_POINTS = 8
const FREQUENCY_HOURS = 24
const SPARKLINE_WINDOW_HOURS = (DATA_POINTS - 1) * FREQUENCY_HOURS

interface ScoutLeague {
  Value: string
  ShortName?: string
  IsCurrent?: boolean
}

interface ScoutPriceLog {
  Price?: number | string | null
  Time?: string | null
  Quantity?: number | string | null
}

interface ScoutCurrencyItem {
  CurrencyItemId?: number | string
  ApiId?: string | null
  Text?: string
  CategoryApiId?: string
  IconUrl?: string | null
  PriceLogs?: Array<ScoutPriceLog | null>
  CurrentPrice?: number | string | null
}

interface ScoutByCategoryResponse {
  CurrentPage?: number
  Pages?: number
  Total?: number
  Items?: ScoutCurrencyItem[]
}

interface ScoutUniqueItem {
  UniqueItemId?: number | string
  ItemId?: number | string
  IconUrl?: string | null
  Text?: string
  Name?: string
  CategoryApiId?: string
  ItemMetadata?: Record<string, unknown> | null
  Type?: string
  PriceLogs?: Array<ScoutPriceLog | null>
  CurrentPrice?: number | string | null
  CurrentQuantity?: number | string | null
}

interface ScoutUniqueByCategoryResponse {
  CurrentPage?: number
  Pages?: number
  Total?: number
  Items?: ScoutUniqueItem[]
}

function toNumber(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

function isHardcoreLeague(name: string): boolean {
  return /^hc\b|^hardcore\b/i.test(name)
}

function leaguePath(league: string): string {
  return `${BASE}/${REALM}/Leagues/${encodeURIComponent(league)}`
}

function toSparklineFrom(
  currentRaw: number | string | null | undefined,
  logs: Array<ScoutPriceLog | null> | undefined
): ExchangeLine['sparkline'] {
  const current = toNumber(currentRaw)
  const logged = (logs ?? [])
    .map(log => (log ? toNumber(log.Price) : null))
    .reverse()

  const prices: Array<number | null> = current === null ? logged : [...logged, current]
  const baseline = prices.find((p): p is number => p !== null && p > 0)
  if (baseline === undefined) return undefined

  const data = prices.map(p => (p === null || p <= 0 ? null : Number((((p / baseline) - 1) * 100).toFixed(4))))
  const last = data.findLast(p => p !== null)
  if (last === undefined) return undefined
  return { totalChange: last, data }
}

function toSparkline(item: ScoutCurrencyItem): ExchangeLine['sparkline'] {
  return toSparklineFrom(item.CurrentPrice, item.PriceLogs)
}

function toLine(item: ScoutCurrencyItem): ExchangeLine | null {
  const id = item.ApiId
  const price = toNumber(item.CurrentPrice)
  if (!id || price === null || price <= 0) return null
  return { id, primaryValue: price, sparkline: toSparkline(item) }
}

function toUniqueLine(item: ScoutUniqueItem): ExchangeLine | null {
  const id = item.UniqueItemId !== undefined && item.UniqueItemId !== null
    ? String(item.UniqueItemId)
    : (item.ItemId !== undefined && item.ItemId !== null ? String(item.ItemId) : '')
  const price = toNumber(item.CurrentPrice)
  if (!id || price === null || price <= 0) return null
  const name = (typeof item.Name === 'string' && item.Name) || (typeof item.Text === 'string' && item.Text) || id
  const metadata = item.ItemMetadata && typeof item.ItemMetadata === 'object' ? item.ItemMetadata : undefined
  const baseType = typeof item.Type === 'string' && item.Type
    ? item.Type
    : (typeof metadata?.base_type === 'string' ? metadata.base_type : undefined)
  const quantity = toNumber(item.CurrentQuantity)
  return {
    id,
    primaryValue: price,
    name,
    image: item.IconUrl ?? undefined,
    category: item.CategoryApiId,
    detailsId: item.Text ?? undefined,
    baseType,
    listingCount: quantity !== null ? quantity : undefined,
    sparkline: toSparklineFrom(item.CurrentPrice, item.PriceLogs)
  }
}

interface ScoutCategoryResult {
  lines: ExchangeLine[]
  items: ExchangeItem[]
}

async function fetchCategoryPages(league: string, category: string): Promise<ScoutCategoryResult> {
  const lines: ExchangeLine[] = []
  const items: ExchangeItem[] = []

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `${leaguePath(league)}/Currencies/ByCategory?category=${encodeURIComponent(category)}&perPage=${PER_PAGE_MAX}&page=${page}&dataPoints=${DATA_POINTS}&frequencyHours=${FREQUENCY_HOURS}`
    const data = await fetchUpstreamJson<ScoutByCategoryResponse>(url, { userAgent: resolveAppUserAgent() })
    const pageItems = data?.Items ?? []
    for (const item of pageItems) {
      if (typeof item.ApiId === 'string' && item.ApiId && typeof item.Text === 'string') {
        items.push({ id: item.ApiId, name: item.Text, image: item.IconUrl ?? undefined, category: item.CategoryApiId })
      }
      const line = toLine(item)
      if (line) lines.push(line)
    }
    if (!data || page >= (data.Pages ?? 1) || pageItems.length === 0) break
  }

  return { lines, items }
}

async function fetchUniqueCategoryPages(league: string, category: string): Promise<ScoutCategoryResult> {
  const lines: ExchangeLine[] = []
  const items: ExchangeItem[] = []

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `${leaguePath(league)}/Uniques/ByCategory?Category=${encodeURIComponent(category)}&perPage=${PER_PAGE_MAX}&page=${page}&dataPoints=${DATA_POINTS}&frequencyHours=${FREQUENCY_HOURS}`
    const data = await fetchUpstreamJson<ScoutUniqueByCategoryResponse>(url, { userAgent: resolveAppUserAgent() })
    const pageItems = data?.Items ?? []
    for (const item of pageItems) {
      const line = toUniqueLine(item)
      if (line) lines.push(line)
      if (line && typeof item.Text === 'string') {
        items.push({ id: line.id, name: line.name ?? item.Text, image: line.image, category: line.category, detailsId: item.Text })
      }
    }
    if (!data || page >= (data.Pages ?? 1) || pageItems.length === 0) break
  }

  return { lines, items }
}

function typicalRatesFromLines(lines: ExchangeLine[]): Record<string, number> {
  const rates: Record<string, number> = {}
  for (const line of lines) {
    if (!TYPICAL_CURRENCY_ID_SET.has(line.id) || line.primaryValue <= 0) continue
    rates[line.id] = 1 / line.primaryValue
  }
  return rates
}

export const poe2scoutProvider: ExchangeProvider = {
  name: 'poe2scout',

  async fetchLeagues(): Promise<PoeLeague[]> {
    const data = await fetchUpstreamJson<ScoutLeague[]>(`${BASE}/${REALM}/Leagues`, { userAgent: resolveAppUserAgent() })
    if (!Array.isArray(data)) return []
    return data
      .filter(l => typeof l.Value === 'string' && l.Value)
      .map(l => ({ id: l.Value, name: l.Value, isCurrent: l.IsCurrent === true }))
  },

  async fetchExchange(league: string, type: ExchangeType): Promise<ExchangeOverviewResponse> {
    const category = POE2SCOUT_CATEGORY_BY_TYPE[type]
    const primary = 'exalted'
    const categoryResult = isUniqueItemType(type)
      ? await fetchUniqueCategoryPages(league, category)
      : await fetchCategoryPages(league, category)
    const referenceLines = type === 'Currency'
      ? categoryResult.lines
      : (await fetchCategoryPages(league, POE2SCOUT_CATEGORY_BY_TYPE.Currency)).lines
    const rates = typicalRatesFromLines(referenceLines)
    if (rates[primary] === undefined) rates[primary] = 1

    return {
      core: {
        items: categoryResult.items,
        rates,
        primary
      },
      lines: categoryResult.lines,
      items: categoryResult.items,
      sparklineWindowHours: SPARKLINE_WINDOW_HOURS
    }
  }
}

export async function fetchCurrentLeagueNames(): Promise<string[]> {
  const data = await fetchUpstreamJson<ScoutLeague[]>(`${BASE}/${REALM}/Leagues`, { userAgent: resolveAppUserAgent() })
  if (!Array.isArray(data)) return []
  return data.filter(l => l.IsCurrent === true).map(l => l.Value).filter((v): v is string => typeof v === 'string')
}

export function pickPrimaryCurrentLeague(names: string[]): string | undefined {
  return names.find(n => !isHardcoreLeague(n)) ?? names[0]
}
