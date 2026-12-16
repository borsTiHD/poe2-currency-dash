import type { CurrencyPoint, CurrencySeries, ExchangeApiResponse, ExchangeLine, ExchangeType } from '~~/shared/types/poe'

export interface ResolvedLine {
  id: string
  name: string
  image?: string
  category?: string
  type: ExchangeType
  primaryValue: number
  volumePrimaryValue?: number
  sparklineTotalChange?: number
  sparkline: Array<number | null>
}

export function resolveLines(data: ExchangeApiResponse): ResolvedLine[] {
  const itemById = new Map<string, { name: string, image?: string, category?: string }>()
  for (const item of data.items ?? []) {
    itemById.set(item.id, { name: item.name, image: item.image, category: item.category })
  }
  // Some payloads also include core.items; merge as fallback
  for (const item of data.core?.items ?? []) {
    if (!itemById.has(item.id)) itemById.set(item.id, { name: item.name, image: item.image, category: item.category })
  }

  return (data.lines ?? []).map(line => toResolvedLine(line, data.type, itemById))
}

function toResolvedLine(
  line: ExchangeLine,
  type: ExchangeType,
  itemById: Map<string, { name: string, image?: string, category?: string }>
): ResolvedLine {
  const meta = itemById.get(line.id)
  return {
    id: line.id,
    name: meta?.name ?? line.id,
    image: meta?.image,
    category: meta?.category,
    type,
    primaryValue: line.primaryValue,
    volumePrimaryValue: line.volumePrimaryValue,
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

export function buildSeries(
  line: ResolvedLine,
  target: ResolvedLine,
  historyPoints: CurrencyPoint[] | undefined
): CurrencySeries | null {
  const converted = toTarget(line.primaryValue, target.primaryValue)
  if (converted === null) return null

  const sparkline = line.sparkline.map((v) => {
    if (v === null || v === undefined) return null
    return toTarget(v, target.primaryValue)
  })

  const history = (historyPoints ?? []).filter(p => isFinitePositive(p.v) && Number.isFinite(p.t))

  return {
    id: line.id,
    name: line.name,
    image: line.image,
    category: line.category,
    type: line.type,
    primaryValue: converted,
    volumePrimaryValue: line.volumePrimaryValue,
    sparklineTotalChange: line.sparklineTotalChange,
    sparkline,
    history
  }
}

export function formatRate(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (value === 0) return '0'
  const abs = Math.abs(value)
  if (abs >= 1) return value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  if (abs >= 0.01) return value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 4 })
  return value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 6 })
}

export function formatChange(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '—'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(2)}%`
}

export function isFinitePositive(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0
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

export function relativeLabel(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
