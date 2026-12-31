import type { ExchangeApiResponse, ExchangeType, MarketApiResponse, MarketCategoryInfo, MoversApiResponse } from '~~/shared/types/poe'
import { priceConversion, resolveTradeCurrency, type PriceConversion } from '~~/shared/utils/priceOrigin'
import { invertRateValue, resolveLines, resolveTypicalCurrencyLines, toTarget } from '~/utils/rates'
import { gggLiquidityValue, illiquidFlags, lineRangeChange, liquidityValue, rankMoverEntries, snapshotChange, type GggLiquidityData, type MoverEntry, type MoversResult } from '~/utils/movers'
import { findTarget } from '~/utils/watchlist'
import { marketMapGroupLabel } from '~/utils/marketMap'
import { isFinitePositive } from '~~/shared/utils/values'

export const MARKET_ALL_TYPES = 'all'
export const MARKET_PAGE_SIZES = [50, 100, 250] as const
export const MARKET_DEFAULT_PAGE_SIZE = 100
/** "All categories" needs at least this many categories with fresh snapshots. */
export const MARKET_MIN_ALL_CATEGORIES = 2

export interface MarketRow {
  key: string
  type: ExchangeType
  id: string
  name: string
  image?: string
  hint?: string
  group: string
  rate: number | null
  change?: number
  /** Traded volume converted into the target currency (never inverted). */
  volume?: number
  /** GGG Currency Exchange volume of the last 24 h converted into the target currency (never inverted). */
  gggVolume?: number
  /** Typical units on offer on the GGG Currency Exchange against the main currencies (last 24 h). */
  gggStock?: number
  /** `gggStock` converted into the target currency (never inverted). */
  gggStockValue?: number
  /** Typical distance of the hourly GGG rate from its 24 h median, percent. */
  gggSwing?: number
  /** Supply value for the liquidity filter, 0 when the item is rarely traded. */
  gggLiquidity?: number
  listings?: number
  sparkline: Array<number | null>
  tradeUrl?: string
  /** Start or latest price is a brief outlier (`/api/market`), not ranked in the movers. */
  unsettled?: boolean
  /** Set when the price is converted instead of coming from trades against the target. */
  conversion?: PriceConversion | null
}

export interface MarketRowOptions {
  targetId: string
  /** Change from the provider sparkline instead of `movers`. */
  external: boolean
  invert: boolean
  /** GGG exchange units per line (`type:id`, `/api/ggg-exchange/volumes`). */
  gggUnits?: Record<string, number>
  /** GGG exchange supply and rate swing per line (same response). */
  gggStats?: GggLiquidityData
  /** `Currency` exchange of the league, converts the provider sparklines of other categories. */
  currency?: ExchangeApiResponse
}

function gggVolumeOf(options: Pick<MarketRowOptions, 'gggUnits'>, key: string, rate: number | null): number | undefined {
  const units = options.gggUnits?.[key]
  return isFinitePositive(units) && isFinitePositive(rate) ? units * rate : undefined
}

function gggStatsOf(options: Pick<MarketRowOptions, 'gggStats'>, key: string, rate: number | null): Pick<MarketRow, 'gggStock' | 'gggStockValue' | 'gggSwing' | 'gggLiquidity'> {
  const stats = options.gggStats?.stats[key]
  if (!stats) return {}
  return {
    gggStock: stats.stock ?? undefined,
    gggStockValue: stats.stock !== null && isFinitePositive(rate) ? stats.stock * rate : undefined,
    gggSwing: stats.swing ?? undefined,
    gggLiquidity: gggLiquidityValue(options.gggStats, key, rate)
  }
}

export function marketRowKey(type: ExchangeType, id: string): string {
  return `${type}:${id}`
}

/** Every line of one category (live `/api/exchange`) in the target, target excluded. */
export function buildMarketRowsFromExchange(
  exchange: ExchangeApiResponse | undefined,
  movers: Pick<MoversApiResponse, 'start' | 'end'> | undefined,
  options: MarketRowOptions
): MarketRow[] {
  if (!exchange) return []
  const lines = resolveLines(exchange, options.currency)
  const target = findTarget(lines, resolveTypicalCurrencyLines(exchange, options.currency), options.targetId)
  const rows: MarketRow[] = []
  for (const line of lines) {
    if (target && line.id === target.id) continue
    const row: MarketRow = {
      key: marketRowKey(exchange.type, line.id),
      type: exchange.type,
      id: line.id,
      name: line.name,
      image: line.image,
      hint: line.baseType,
      group: marketMapGroupLabel(line.category ?? ''),
      rate: null,
      listings: isFinitePositive(line.listingCount) ? line.listingCount : undefined,
      sparkline: [],
      tradeUrl: line.tradeUrl
    }
    if (target) {
      const rate = toTarget(line.primaryValue, target.primaryValue)
      row.rate = options.invert ? invertRateValue(rate) : rate
      if (isFinitePositive(line.volumePrimaryValue)) row.volume = line.volumePrimaryValue / target.primaryValue
      row.gggVolume = gggVolumeOf(options, row.key, rate)
      Object.assign(row, gggStatsOf(options, row.key, rate))
      row.conversion = priceConversion(line, target)
      const range = lineRangeChange(line, target, { external: options.external, invert: options.invert, movers })
      row.change = range.change
      row.sparkline = range.sparkline
    }
    rows.push(row)
  }
  return rows
}

/** Items of all tracked categories (`/api/market`) in the target, target excluded. */
export function buildMarketRowsFromOverview(
  market: MarketApiResponse | undefined,
  options: Omit<MarketRowOptions, 'external'>
): MarketRow[] {
  if (!market) return []
  const rows: MarketRow[] = []
  for (const item of market.items) {
    if (item.type === 'Currency' && item.id === options.targetId) continue
    const reference = market.references[item.type]
    const targetEnd = reference?.end[options.targetId]
    const targetStart = reference?.start?.[options.targetId]
    const row: MarketRow = {
      key: marketRowKey(item.type, item.id),
      type: item.type,
      id: item.id,
      name: item.name,
      image: item.image,
      hint: item.baseType,
      group: marketMapGroupLabel(item.category ?? ''),
      rate: null,
      listings: isFinitePositive(item.listingCount) ? item.listingCount : undefined,
      sparkline: [],
      unsettled: item.unsettled
    }
    if (isFinitePositive(targetEnd)) {
      const rate = toTarget(item.value, targetEnd)
      row.rate = options.invert ? invertRateValue(rate) : rate
      if (isFinitePositive(item.volume)) row.volume = item.volume / targetEnd
      row.gggVolume = gggVolumeOf(options, row.key, rate)
      Object.assign(row, gggStatsOf(options, row.key, rate))
      row.conversion = priceConversion(
        { ...item, primaryValue: item.value, tradeCurrency: resolveTradeCurrency(item.id, item.tradeCurrency) },
        { id: options.targetId, primaryValue: targetEnd, tradeCurrency: resolveTradeCurrency(options.targetId, 'divine') }
      )
      if (isFinitePositive(item.startValue) && isFinitePositive(targetStart)) {
        row.change = snapshotChange({
          start: { t: 0, rates: { [item.id]: item.startValue, [options.targetId]: targetStart } },
          end: { t: 1, rates: { [item.id]: item.value, [options.targetId]: targetEnd } }
        }, item.id, options.targetId, options.invert)
      }
    }
    rows.push(row)
  }
  return rows
}

export interface MarketFilterOptions {
  query: string
  types?: ReadonlySet<ExchangeType>
  liquidOnly: boolean
}

/**
 * Text search (name, id, base type, group), optional category filter and "liquid only":
 * hides the lower liquidity quartile per category (GGG supply, volume and listing counts are
 * not comparable with each other), skipped for categories with too little liquidity data.
 */
export function filterMarketRows(rows: MarketRow[], options: MarketFilterOptions): { rows: MarketRow[], hiddenIlliquid: number } {
  const term = options.query.trim().toLowerCase()
  const illiquid = new Set<string>()
  if (options.liquidOnly) {
    const byType = new Map<ExchangeType, MarketRow[]>()
    for (const row of rows) {
      const list = byType.get(row.type) ?? []
      list.push(row)
      byType.set(row.type, list)
    }
    for (const list of byType.values()) {
      const flags = illiquidFlags(list.map(row => ({
        ggg: row.gggLiquidity,
        provider: liquidityValue({ volumePrimaryValue: row.volume, listingCount: row.listings })
      })))
      list.forEach((row, index) => {
        if (flags[index]) illiquid.add(row.key)
      })
    }
  }
  let hiddenIlliquid = 0
  const out: MarketRow[] = []
  for (const row of rows) {
    if (options.types && !options.types.has(row.type)) continue
    if (term
      && !row.name.toLowerCase().includes(term)
      && !row.id.toLowerCase().includes(term)
      && !row.hint?.toLowerCase().includes(term)
      && !row.group.toLowerCase().includes(term)) continue
    if (illiquid.has(row.key)) {
      hiddenIlliquid++
      continue
    }
    out.push(row)
  }
  return { rows: out, hiddenIlliquid }
}

/**
 * Strongest movers over all categories. "Liquid only" judges every item within its category and, while GGG
 * exchange data exists, leaves out items that are not traded there (uniques, tracked items): their prices are
 * estimated from few listings and would fill the whole list.
 */
export function rankMarketMovers(rows: MarketRow[], options: { liquidOnly: boolean, showOutliers?: boolean, hint?: (row: MarketRow) => string | undefined }): MoversResult {
  const hasChange = (row: MarketRow) => row.change !== undefined && Number.isFinite(row.change)
  const exchangeOnly = options.liquidOnly && rows.some(row => row.gggLiquidity !== undefined)
  const kept = filterMarketRows(rows, { query: '', liquidOnly: options.liquidOnly }).rows
    .filter(row => hasChange(row) && (!exchangeOnly || row.gggLiquidity !== undefined))
  const entries = kept.map((row): MoverEntry => ({
    type: row.type,
    id: row.id,
    name: row.name,
    image: row.image,
    hint: options.hint?.(row) ?? row.hint,
    change: row.change!,
    rate: row.rate,
    unsettled: row.unsettled,
    conversion: row.conversion
  }))
  return rankMoverEntries(entries, { hiddenIlliquid: rows.filter(hasChange).length - kept.length, showOutliers: options.showOutliers })
}

export function availableMarketCategories(categories: MarketCategoryInfo[] | undefined): MarketCategoryInfo[] {
  return (categories ?? []).filter(category => category.status === 'ok' && category.itemCount > 0)
}

export function marketBreadth(rows: MarketRow[]): { up: number, down: number, flat: number } {
  const out = { up: 0, down: 0, flat: 0 }
  for (const row of rows) {
    if (row.change === undefined || !Number.isFinite(row.change)) continue
    if (row.change > 0.05) out.up++
    else if (row.change < -0.05) out.down++
    else out.flat++
  }
  return out
}

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / Math.max(1, pageSize)))
}
