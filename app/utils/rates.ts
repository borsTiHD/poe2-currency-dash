import type { CurrencyPoint, CurrencySeries, ExchangeApiResponse, ExchangeLine, ExchangeType } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META, resolveTypicalCurrencyPrimaryValues } from '~~/shared/utils/typicalCurrencies'
import { priceConversion, resolveTradeCurrency, type PriceOrigin } from '~~/shared/utils/priceOrigin'
import { TRACKED_ITEMS_TYPE, rangeModeToMs, type ChangeRangeMode } from '~~/shared/types/constants'
import { compareByLabel } from '~/utils/sort'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { isFinitePositive } from '~~/shared/utils/values'

export interface ResolvedLine extends PriceOrigin {
  id: string
  name: string
  image?: string
  category?: string
  type: ExchangeType
  primaryValue: number
  volumePrimaryValue?: number
  baseType?: string
  listingCount?: number
  corrupted?: boolean
  levelRequired?: number
  variant?: string
  tradeUrl?: string
  sparklineTotalChange?: number
  sparkline: Array<number | null>
}

/**
 * Divine, Exalted and Chaos Orb priced in the reference currency of `data`. With the `Currency` exchange of the
 * same league they also carry its 7 day trend; without it they count as stable.
 */
export function resolveTypicalCurrencyLines(data: ExchangeApiResponse | undefined, currency?: ExchangeApiResponse): ResolvedLine[] {
  if (!data) return []
  const trends = new Map((currency && sharesReference(data, currency) ? resolveLines(currency) : []).map(line => [line.id, line]))
  const values = resolveTypicalCurrencyPrimaryValues(data.core)
  const out: ResolvedLine[] = []
  for (const id of TYPICAL_CURRENCY_IDS) {
    const value = values[id]
    if (!isFinitePositive(value)) continue
    const meta = TYPICAL_CURRENCY_META[id]
    out.push({
      id,
      name: meta.name,
      image: meta.image,
      category: 'Currency',
      type: 'Currency',
      primaryValue: value,
      tradeCurrency: resolveTradeCurrency(id, 'divine'),
      sparklineTotalChange: trends.get(id)?.sparklineTotalChange,
      sparkline: trends.get(id)?.sparkline ?? []
    })
  }
  return out
}

export interface TargetOption {
  label: string
  value?: string
  avatar?: { src: string, alt: string }
  description?: string
  type?: 'label'
}

export function buildTargetOptionGroups(options: {
  typicalLines: ResolvedLine[]
  categoryLines: ResolvedLine[]
  categoryLabel: string
  typicalLabel?: string
  categoryItemsLabel?: string
  isSelectable?: (line: ResolvedLine) => boolean
}): TargetOption[][] {
  const { typicalLines, categoryLines, categoryLabel } = options
  const isSelectable = options.isSelectable ?? (() => true)
  const typicalLabel = options.typicalLabel ?? 'Typical currencies'
  const categoryItemsLabel = options.categoryItemsLabel ?? `${categoryLabel} items`
  const toOption = (line: ResolvedLine): TargetOption => ({
    label: line.name,
    value: line.id,
    avatar: line.image ? { src: line.image, alt: line.name } : undefined
  })
  const typicalIds = new Set(typicalLines.map(l => l.id))
  const typicalOptions = typicalLines.filter(isSelectable).map(toOption).sort(compareByLabel)
  const categoryOptions = categoryLines
    .filter(l => !typicalIds.has(l.id))
    .filter(isSelectable)
    .map(toOption)
    .sort(compareByLabel)
  const groups: TargetOption[][] = []
  if (typicalOptions.length) {
    groups.push([{ type: 'label', label: typicalLabel }, ...typicalOptions])
  }
  if (categoryOptions.length) {
    groups.push([{ type: 'label', label: categoryItemsLabel }, ...categoryOptions])
  }
  return groups
}

function sharesReference(data: ExchangeApiResponse, currency: ExchangeApiResponse): boolean {
  return data.league === currency.league && Boolean(data.core?.primary) && data.core.primary === currency.core?.primary
}

/**
 * poe.ninja sparklines follow the price in the currency an item is traded most against (`maxVolumeCurrency`),
 * not in the reference currency of `primaryValue`. Returns the change of a line against the reference currency,
 * or null when the trend of its trade currency is unknown.
 */
function sparklineAgainstPrimary(
  line: ExchangeLine,
  primary: string,
  currencies: Map<string, ExchangeLine>,
  visited: string[] = []
): ExchangeLine['sparkline'] | null {
  const own = line.sparkline
  const quote = line.maxVolumeCurrency
  if (!own || !quote || quote === primary) return own
  if (line.id === primary) return { totalChange: 0, data: own.data.map(() => 0) }
  const quoteLine = currencies.get(quote)
  if (!quoteLine || visited.includes(quote)) return null
  const trend = sparklineAgainstPrimary(quoteLine, primary, currencies, [...visited, line.id])
  if (!trend) return null
  const combine = (a: number, b: number) => ((1 + a / 100) * (1 + b / 100) - 1) * 100
  return {
    totalChange: combine(own.totalChange, trend.totalChange),
    data: own.data.map((value, index) => {
      const other = trend.data[index] ?? null
      return value === null || other === null ? null : combine(value, other)
    })
  }
}

/**
 * Lines with names and icons. `currency` is the `Currency` exchange of the same league: with it the sparklines
 * are converted to the reference currency; without it other categories keep the trend in their trade currency.
 */
export function resolveLines(data: ExchangeApiResponse, currency?: ExchangeApiResponse): ResolvedLine[] {
  const itemById = new Map<string, { name: string, image?: string, category?: string }>()
  for (const item of data.items ?? []) {
    itemById.set(item.id, { name: item.name, image: item.image, category: item.category })
  }
  // Some payloads also include core.items; merge as fallback
  for (const item of data.core?.items ?? []) {
    if (!itemById.has(item.id)) itemById.set(item.id, { name: item.name, image: item.image, category: item.category })
  }

  const source = data.type === 'Currency' ? data : currency
  const primary = data.core?.primary
  const convertible = source && primary && sharesReference(data, source)
  const currencies = new Map((convertible ? source.lines ?? [] : []).map(line => [line.id, line]))
  return (data.lines ?? []).map((line) => {
    const sparkline = convertible ? sparklineAgainstPrimary(line, primary, currencies) : null
    return toResolvedLine(sparkline ? { ...line, sparkline } : line, data.type, itemById)
  })
}

function toResolvedLine(
  line: ExchangeLine,
  type: ExchangeType,
  itemById: Map<string, { name: string, image?: string, category?: string }>
): ResolvedLine {
  const meta = itemById.get(line.id)
  return {
    id: line.id,
    name: meta?.name ?? line.name ?? line.id,
    image: meta?.image ?? line.image,
    category: meta?.category ?? line.category,
    type,
    primaryValue: line.primaryValue,
    volumePrimaryValue: line.volumePrimaryValue,
    baseType: line.baseType,
    listingCount: line.listingCount,
    corrupted: line.corrupted,
    levelRequired: line.levelRequired,
    variant: line.variant,
    tradeUrl: line.tradeUrl,
    tradeCurrency: resolveTradeCurrency(line.id, line.tradeCurrency ?? line.maxVolumeCurrency),
    directRates: line.directRates,
    sparklineTotalChange: line.sparkline?.totalChange,
    sparkline: line.sparkline?.data ?? []
  }
}

/**
 * Convert a raw primaryValue into a value expressed in the target currency.
 *
 * poe.ninja `primaryValue` is the value of 1 unit of the item in the endpoint's
 * reference/primary denomination. Therefore the cross-rate is:
 *   valueInTarget = primaryValue(coin) / primaryValue(target)
 *
 * This holds even when primaryValue < 1 (items per reference) as long as both
 * sides use the same reference unit — the ratio cancels the unit out.
 */
export function toTarget(value: number, targetPrimaryValue: number): number | null {
  if (!isFinitePositive(value) || !isFinitePositive(targetPrimaryValue)) return null
  const result = value / targetPrimaryValue
  return Number.isFinite(result) && result > 0 ? result : null
}

/**
 * Reconstruct an absolute primaryValue at a sparkline point.
 * poe.ninja sparkline.data contains percent-change values over 7 days
 * (last value ~= totalChange, 0 = baseline). We anchor to the current
 * primaryValue to get an approximate absolute price at each point.
 */
function resolveSparklineTotalChange(line: ResolvedLine): number | undefined {
  if (typeof line.sparklineTotalChange === 'number' && Number.isFinite(line.sparklineTotalChange)) {
    return line.sparklineTotalChange
  }
  for (let i = line.sparkline.length - 1; i >= 0; i--) {
    const value = line.sparkline[i]
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return undefined
}

function sparklineToPrimaryValue(
  currentPrimaryValue: number,
  sparkPercent: number | null,
  totalChangePercent: number | undefined
): number | null {
  if (sparkPercent === null || sparkPercent === undefined) return null
  if (!isFinitePositive(currentPrimaryValue)) return null
  if (typeof totalChangePercent !== 'number' || !Number.isFinite(totalChangePercent)) return null
  const denom = 1 + totalChangePercent / 100
  if (!Number.isFinite(denom) || denom <= 0) return null
  const base = currentPrimaryValue / denom
  const value = base * (1 + sparkPercent / 100)
  return Number.isFinite(value) && value > 0 ? value : null
}

export function buildSeriesWithTargetSparkline(
  line: ResolvedLine,
  target: ResolvedLine,
  historyPoints: CurrencyPoint[] | undefined,
  volumeHistoryPoints?: CurrencyPoint[],
  external = false
): CurrencySeries | null {
  const converted = toTarget(line.primaryValue, target.primaryValue)
  if (converted === null) return null
  const conversion = priceConversion(line, target)

  const coinTotalChange = resolveSparklineTotalChange(line)
  const targetTotalChange = resolveSparklineTotalChange(target)
  const maxLen = Math.max(line.sparkline.length, target.sparkline.length)
  const sparkline: Array<number | null> = []
  for (let i = 0; i < maxLen; i++) {
    const coinPct = line.sparkline[i] ?? null
    if (coinPct === null) {
      sparkline.push(null)
      continue
    }
    const targetPct = target.sparkline[i] ?? null
    const coinAtT = sparklineToPrimaryValue(line.primaryValue, coinPct, coinTotalChange)
    // If target has no sparkline point, fall back to current target value
    // (assumes target stable) so we still render the coin's trend.
    const targetAtT = targetPct !== null
      ? sparklineToPrimaryValue(target.primaryValue, targetPct, targetTotalChange)
      : target.primaryValue
    if (coinAtT === null || targetAtT === null) {
      sparkline.push(null)
      continue
    }
    sparkline.push(toTarget(coinAtT, targetAtT))
  }

  const history = (historyPoints ?? []).filter(p => isFinitePositive(p.v) && Number.isFinite(p.t))
  const volumeHistory = (volumeHistoryPoints ?? []).filter(p => isFinitePositive(p.v) && Number.isFinite(p.t))

  return {
    id: line.id,
    name: line.name,
    image: line.image,
    category: line.category,
    type: line.type,
    primaryValue: converted,
    volumePrimaryValue: line.volumePrimaryValue,
    baseType: line.baseType,
    listingCount: line.listingCount,
    corrupted: line.corrupted,
    levelRequired: line.levelRequired,
    variant: line.variant,
    tradeUrl: line.tradeUrl,
    ...(conversion ? { conversion } : {}),
    sparklineTotalChange: line.sparklineTotalChange,
    external,
    sparkline,
    history,
    volumeHistory
  }
}

export function formatRate(value: number | null | undefined): string {
  return formatNumber(value, 1)
}

export function formatRateDisplay(value: number | null | undefined): string {
  const formatted = formatRate(value)
  if (formatted === '0' && typeof value === 'number' && value > 0) return '<0.1'
  return formatted
}

export function formatChartNumber(value: number | null | undefined): string {
  if (typeof value === 'number' && Number.isFinite(value) && value !== 0 && Math.abs(value) < 0.05) {
    return value.toLocaleString('en-US', { maximumSignificantDigits: 2 })
  }
  return formatNumber(value, 1)
}

export function formatCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (Object.is(value, -0) || value === 0) return '0'
  const abs = Math.abs(value)
  if (abs < 1000) return formatNumber(value, 1)
  const sign = value < 0 ? '-' : ''
  let divisor = 1e3
  let suffix = 'k'
  if (abs >= 1e9) {
    divisor = 1e9
    suffix = 'b'
  } else if (abs >= 1e6) {
    divisor = 1e6
    suffix = 'm'
  }
  const scaled = abs / divisor
  const decimals = scaled >= 100 ? 0 : 1
  return `${sign}${stripTrailingZeros(scaled.toFixed(decimals))}${suffix}`
}

function formatNumber(value: number | null | undefined, maxDecimals: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (Object.is(value, -0) || value === 0) return '0'

  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''

  if (abs >= 100) return sign + Math.round(abs).toLocaleString('en-US', { maximumFractionDigits: 0 })

  const decimals = abs >= 10 ? Math.min(maxDecimals, 1) : maxDecimals
  const factor = 10 ** decimals
  const rounded = Math.round(abs * factor) / factor
  const fixed = rounded.toFixed(decimals)
  return sign + stripTrailingZeros(fixed)
}

function stripTrailingZeros(value: string): string {
  return value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')
}

export function invertRateValue(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return null
  return 1 / value
}

function invertHistoryPoint(p: CurrencyPoint): CurrencyPoint | null {
  const v = invertRateValue(p.v)
  if (v === null) return null
  const point: CurrencyPoint = { t: p.t, v }
  const open = invertRateValue(p.o)
  if (open !== null) point.o = open
  const high = invertRateValue(p.l)
  if (high !== null) point.h = high
  const low = invertRateValue(p.h)
  if (low !== null) point.l = low
  if (p.n !== undefined) point.n = p.n
  if (p.g !== undefined) point.g = p.g
  return point
}

export function invertCurrencySeries(series: CurrencySeries): CurrencySeries {
  return {
    ...series,
    primaryValue: invertRateValue(series.primaryValue) ?? series.primaryValue,
    sparkline: series.sparkline.map(v => invertRateValue(v)),
    history: series.history
      .map(invertHistoryPoint)
      .filter((p): p is CurrencyPoint => p !== null)
  }
}

export function computePercentChange(values: Array<number | null>): number | undefined {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0)
  if (nums.length < 2) return undefined
  const first = nums[0]
  const last = nums[nums.length - 1]
  if (first === undefined || last === undefined || first <= 0) return undefined
  const change = ((last - first) / first) * 100
  return Number.isFinite(change) ? change : undefined
}

/** Mini sparkline and change of a series for the range it was built for (`series.external`: provider trend, else snapshots). */
export function seriesForRange(series: Pick<CurrencySeries, 'external' | 'sparkline' | 'history'>): { sparkline: Array<number | null>, change?: number } {
  if (series.external) return { sparkline: series.sparkline, change: computePercentChange(series.sparkline) }

  const sparkline = downsampleValues(series.history.map(p => p.v), MINI_SPARKLINE_MAX_POINTS)
  const points = series.history.filter(p => isFinitePositive(p.v) && Number.isFinite(p.t))
  const first = points[0]
  const last = points[points.length - 1]
  if (!first || !last) return { sparkline, change: undefined }
  const start = isFinitePositive(first.o) ? first.o : first.v
  const end = last.v
  if (!isFinitePositive(start) || !isFinitePositive(end)) return { sparkline, change: undefined }
  const change = ((end - start) / start) * 100
  return { sparkline, change: Number.isFinite(change) ? change : undefined }
}

const MINI_SPARKLINE_MAX_POINTS = 120

export function downsampleValues(values: number[], maxPoints: number): number[] {
  if (values.length <= maxPoints || maxPoints < 2) return values
  const out: number[] = []
  const step = (values.length - 1) / (maxPoints - 1)
  for (let i = 0; i < maxPoints; i++) out.push(values[Math.round(i * step)]!)
  return out
}

export function formatChange(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '—'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(1)}%`
}

/** Color of a change; gray while it is shown as `0.0%`. */
export function changeClass(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || Math.abs(value) < 0.05) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}

export function formatSwing(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `±${value.toFixed(1)}%`
}

export function sparklineLabels(points: Array<number | null>, totalHours = 168): string[] {
  // poe.ninja sparkline is 7 days of hourly-ish buckets; we label by "Xd ago".
  // We don't get exact timestamps, so we distribute evenly over 7 days.
  const count = points.length
  if (count === 0) return []
  const now = Date.now()
  const stepMs = (totalHours * 60 * 60 * 1000) / Math.max(1, count - 1)
  const start = now - totalHours * 60 * 60 * 1000
  return points.map((_, i) => new Date(start + i * stepMs).toISOString())
}

export function historyLabels(points: CurrencyPoint[]): string[] {
  return points.map(p => new Date(p.t).toISOString())
}

export function relativeLabel(iso: string, locale?: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(locale, { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/**
 * Whether a range shows the provider's 7 day trend. It is only the fallback for categories whose own snapshots do
 * not cover the last 7 days (`weekCovered`, see `useRecording().isExternalRange`); tracked items never have one.
 */
export function usesExternalSparkline(range: ChangeRangeMode, type: ExchangeType | undefined, weekCovered: boolean): boolean {
  return range === '7d' && type !== TRACKED_ITEMS_TYPE && !weekCovered
}

export function rangeToMs(range: RangeMode): number | null {
  return rangeModeToMs(range)
}

export const MIN_TARGET_AMOUNT = 0.01
export const MAX_TARGET_AMOUNT = 100000

export function normalizeTargetAmount(value: unknown): number | null {
  const parsed = typeof value === 'string' && value.trim() ? Number(value) : value
  if (!isFinitePositive(parsed)) return null
  const rounded = Math.round(parsed * 100) / 100
  if (rounded < MIN_TARGET_AMOUNT || rounded > MAX_TARGET_AMOUNT) return null
  return rounded
}

export function formatTargetAmount(amount: number): string {
  return amount.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

function scaleValue(value: number | undefined, factor: number): number | undefined {
  return value === undefined ? undefined : value * factor
}

function scaleHistoryPoint(p: CurrencyPoint, factor: number): CurrencyPoint {
  const point: CurrencyPoint = { t: p.t, v: p.v * factor }
  const open = scaleValue(p.o, factor)
  if (open !== undefined) point.o = open
  const high = scaleValue(p.h, factor)
  if (high !== undefined) point.h = high
  const low = scaleValue(p.l, factor)
  if (low !== undefined) point.l = low
  if (p.n !== undefined) point.n = p.n
  if (p.g !== undefined) point.g = p.g
  return point
}

export function scaleCurrencySeries(series: CurrencySeries, factor: number): CurrencySeries {
  if (!isFinitePositive(factor) || factor === 1) return series
  return {
    ...series,
    primaryValue: series.primaryValue * factor,
    sparkline: series.sparkline.map(v => (typeof v === 'number' ? v * factor : v)),
    history: series.history.map(p => scaleHistoryPoint(p, factor))
  }
}

export function toTargetAmount(value: number, targetPrimaryValue: number, amount: number): number | null {
  if (!isFinitePositive(amount)) return null
  return toTarget(value, targetPrimaryValue * amount)
}
