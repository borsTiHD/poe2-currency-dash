import type { CurrencyPoint, ExchangeApiResponse, ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { EXCHANGE_TYPES } from '~~/shared/types/constants'
import { priceConversion, type PriceConversion } from '~~/shared/utils/priceOrigin'
import { resolveLines, resolveTypicalCurrencyLines, toTarget, type ResolvedLine } from '~/utils/rates'

export const MAX_PORTFOLIO_POSITIONS = 500
export const MAX_PORTFOLIO_CATEGORIES = 15
export const MAX_PORTFOLIO_AMOUNT = 1e9
/** A position's last known history value is carried forward this long before a bucket counts as incomplete. */
export const PORTFOLIO_FILL_FORWARD_MS = 3 * 60 * 60 * 1000

export interface PortfolioPosition {
  type: ExchangeType
  id: string
  amount: number
  name?: string
  image?: string
}

export type PortfolioStore = Record<string, PortfolioPosition[]>

export type PortfolioAddResult = 'added' | 'updated' | 'limitPositions' | 'limitCategories' | 'invalid'

export function portfolioKey(position: Pick<PortfolioPosition, 'type' | 'id'>): string {
  return `${position.type}:${position.id}`
}

function isExchangeType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && (EXCHANGE_TYPES as string[]).includes(value)
}

export function normalizeAmount(value: unknown): number | null {
  const amount = typeof value === 'string' ? Number(value.replace(',', '.')) : value
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null
  return Math.min(MAX_PORTFOLIO_AMOUNT, Math.round(amount * 1000) / 1000)
}

/** Validates a position list (from storage or an import); invalid entries are dropped, duplicates merged, limits applied. */
export function parsePositions(list: unknown): PortfolioPosition[] {
  if (!Array.isArray(list)) return []
  const out: PortfolioPosition[] = []
  const index = new Map<string, PortfolioPosition>()
  const types = new Set<ExchangeType>()
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const { type, id, amount, name, image } = item as Record<string, unknown>
    const value = normalizeAmount(amount)
    if (!isExchangeType(type) || typeof id !== 'string' || !id || id.length > 200 || value === null) continue
    const key = portfolioKey({ type, id })
    const existing = index.get(key)
    if (existing) {
      existing.amount = Math.min(MAX_PORTFOLIO_AMOUNT, existing.amount + value)
      continue
    }
    if (out.length >= MAX_PORTFOLIO_POSITIONS) continue
    if (!types.has(type) && types.size >= MAX_PORTFOLIO_CATEGORIES) continue
    const position: PortfolioPosition = { type, id, amount: value }
    if (typeof name === 'string' && name) position.name = name.slice(0, 200)
    if (typeof image === 'string' && /^https:\/\//.test(image)) position.image = image
    types.add(type)
    index.set(key, position)
    out.push(position)
  }
  return out
}

export function parsePortfolioStore(raw: string | null): PortfolioStore {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    const leagues = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>).leagues : undefined
    if (!leagues || typeof leagues !== 'object' || Array.isArray(leagues)) return {}
    const out: PortfolioStore = {}
    for (const [league, list] of Object.entries(leagues as Record<string, unknown>)) {
      const positions = parsePositions(list)
      if (league && positions.length) out[league] = positions
    }
    return out
  } catch {
    return {}
  }
}

export function serializePortfolioStore(store: PortfolioStore): string {
  const leagues: PortfolioStore = {}
  for (const [league, positions] of Object.entries(store)) if (positions.length) leagues[league] = positions
  return JSON.stringify({ leagues })
}

export function buildPortfolioExport(league: string, positions: PortfolioPosition[]): string {
  return JSON.stringify({
    format: 'poe2-currency-dash.portfolio',
    version: 1,
    league,
    positions: positions.map(({ type, id, amount, name }) => ({ type, id, amount, ...(name ? { name } : {}) }))
  }, null, 2)
}

/** Accepts an export file (`{ positions }`) or a bare position array. */
export function parsePortfolioImport(text: string): PortfolioPosition[] | null {
  try {
    const parsed: unknown = JSON.parse(text)
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>).positions : undefined
    if (!Array.isArray(list)) return null
    return parsePositions(list)
  } catch {
    return null
  }
}

export function portfolioTypes(positions: PortfolioPosition[]): ExchangeType[] {
  return Array.from(new Set(positions.map(position => position.type)))
}

/** Sets the amount of a position (adds it when new), respecting position and category limits. */
export function upsertPosition(
  positions: PortfolioPosition[],
  position: PortfolioPosition
): { positions: PortfolioPosition[], result: PortfolioAddResult } {
  const amount = normalizeAmount(position.amount)
  if (amount === null || !position.id) return { positions, result: 'invalid' }
  const key = portfolioKey(position)
  const index = positions.findIndex(item => portfolioKey(item) === key)
  if (index >= 0) {
    const next = [...positions]
    next[index] = { ...next[index]!, amount, ...(position.name ? { name: position.name } : {}), ...(position.image ? { image: position.image } : {}) }
    return { positions: next, result: 'updated' }
  }
  if (positions.length >= MAX_PORTFOLIO_POSITIONS) return { positions, result: 'limitPositions' }
  const types = portfolioTypes(positions)
  if (!types.includes(position.type) && types.length >= MAX_PORTFOLIO_CATEGORIES) return { positions, result: 'limitCategories' }
  return { positions: [...positions, { ...position, amount }], result: 'added' }
}

export type PortfolioRowStatus = 'ok' | 'loading' | 'missing' | 'error'

export interface PortfolioRow {
  key: string
  position: PortfolioPosition
  name: string
  image?: string
  hint?: string
  status: PortfolioRowStatus
  unitValue: number | null
  conversion?: PriceConversion | null
  value: number | null
  share: number | null
}

export interface PortfolioCategoryState {
  exchange?: ExchangeApiResponse
  loading: boolean
  error: boolean
}

export interface PortfolioValuation {
  rows: PortfolioRow[]
  total: number
  valuedCount: number
}

function findTarget(exchange: ExchangeApiResponse, lines: ResolvedLine[], targetId: string): ResolvedLine | undefined {
  return lines.find(line => line.id === targetId) ?? resolveTypicalCurrencyLines(exchange).find(line => line.id === targetId)
}

/** Current value of every position in the target currency (amount × cross rate) and its share of the total. */
export function valuePortfolio(
  positions: PortfolioPosition[],
  categories: Partial<Record<ExchangeType, PortfolioCategoryState>>,
  targetId: string
): PortfolioValuation {
  const resolved = new Map<ExchangeType, { lines: Map<string, ResolvedLine>, target?: ResolvedLine }>()
  const rows = positions.map((position): PortfolioRow => {
    const base: PortfolioRow = {
      key: portfolioKey(position),
      position,
      name: position.name ?? position.id,
      image: position.image,
      status: 'loading',
      unitValue: null,
      value: null,
      share: null
    }
    const state = categories[position.type]
    if (!state?.exchange) {
      if (state?.error) return { ...base, status: 'error' }
      return state?.loading === false ? { ...base, status: 'missing' } : base
    }
    let category = resolved.get(position.type)
    if (!category) {
      const lines = resolveLines(state.exchange)
      category = { lines: new Map(lines.map(line => [line.id, line])), target: findTarget(state.exchange, lines, targetId) }
      resolved.set(position.type, category)
    }
    const line = category.lines.get(position.id)
    if (!line) return { ...base, status: 'missing' }
    const row: PortfolioRow = { ...base, name: line.name, image: line.image ?? position.image, hint: line.baseType, status: 'ok' }
    const unitValue = category.target ? toTarget(line.primaryValue, category.target.primaryValue) : null
    if (unitValue === null || !Number.isFinite(unitValue)) return row
    row.unitValue = unitValue
    row.conversion = category.target ? priceConversion(line, category.target) : null
    row.value = unitValue * position.amount
    return row
  })
  const total = rows.reduce((sum, row) => sum + (row.value ?? 0), 0)
  for (const row of rows) if (row.value !== null && total > 0) row.share = row.value / total
  return { rows, total, valuedCount: rows.filter(row => row.value !== null).length }
}

export type ItemRarity = 'normal' | 'magic' | 'rare'

/** Precursor tablets share one name per rarity, only the id tells them apart. */
export function itemRarity(type: ExchangeType, id: string): ItemRarity | null {
  if (type !== 'PrecursorTablets') return null
  return (/-(normal|magic|rare)$/.exec(id)?.[1] as ItemRarity | undefined) ?? null
}

/** Percent below the 3 day high from which a position gets a notice and a warning. */
export const PORTFOLIO_DROP_NOTICE = 25
export const PORTFOLIO_DROP_WARNING = 50

export type PortfolioDropLevel = 'notice' | 'warning'

export interface PortfolioDrop {
  key: string
  name: string
  percent: number
  level: PortfolioDropLevel
}

export interface PortfolioDrops {
  /** Affected positions, largest fall first. */
  drops: PortfolioDrop[]
  /** Share of the total value in positions with a warning (0-1). */
  share: number
  /** Names of positions without enough exchange trades to judge. */
  unchecked: string[]
}

export function portfolioDropLevel(percent: number): PortfolioDropLevel | null {
  if (percent >= PORTFOLIO_DROP_WARNING) return 'warning'
  return percent >= PORTFOLIO_DROP_NOTICE ? 'notice' : null
}

/** Positions far below their 3 day high; `percentByKey` comes from `/api/ggg-exchange/drops`. */
export function findPortfolioDrops(rows: PortfolioRow[], percentByKey: Record<string, number>): PortfolioDrops {
  const drops: PortfolioDrop[] = []
  const unchecked: string[] = []
  let share = 0
  for (const row of rows) {
    if (row.status !== 'ok') continue
    const percent = percentByKey[row.key]
    if (percent === undefined) {
      unchecked.push(row.name)
      continue
    }
    const level = portfolioDropLevel(percent)
    if (!level) continue
    drops.push({ key: row.key, name: row.name, percent, level })
    if (level === 'warning') share += row.share ?? 0
  }
  return { drops: drops.sort((a, b) => b.percent - a.percent || a.name.localeCompare(b.name)), share, unchecked }
}

export type PortfolioSort = 'value' | 'name' | 'category'

export function sortPortfolioRows(rows: PortfolioRow[], sort: PortfolioSort): PortfolioRow[] {
  const out = [...rows]
  if (sort === 'name') return out.sort((a, b) => a.name.localeCompare(b.name))
  if (sort === 'category') return out.sort((a, b) => a.position.type.localeCompare(b.position.type) || (b.value ?? -1) - (a.value ?? -1))
  return out.sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.name.localeCompare(b.name))
}

export interface PortfolioHistoryPoint {
  t: number
  v: number
}

export interface PortfolioHistory {
  points: PortfolioHistoryPoint[]
  /** Positions that have history in the range (only those are part of the value curve). */
  coveredKeys: string[]
  /** Positions without any history in the range (current value only). */
  missingKeys: string[]
  /** Share of the current total that the curve covers. */
  coveredShare: number
  /** Buckets dropped because a covered position had no value within the fill-forward window. */
  gapCount: number
}

/**
 * Sums amount × historical rate per bucket. Every position with history in the range is part of the curve;
 * its last value is carried forward up to PORTFOLIO_FILL_FORWARD_MS, buckets where a position has no value
 * (before its first point or after a longer gap) are left out instead of showing a misleading dip.
 */
export function buildPortfolioHistory(
  positions: PortfolioPosition[],
  histories: Partial<Record<ExchangeType, HistoryApiResponse>>,
  options: { targetId: string, valuation?: PortfolioValuation, fillForwardMs?: number }
): PortfolioHistory {
  const series: Array<{ key: string, amount: number, points: CurrencyPoint[] }> = []
  const missingKeys: string[] = []
  const constantKeys: string[] = []
  let constant = 0
  for (const position of positions) {
    const key = portfolioKey(position)
    if (position.id === options.targetId) {
      constant += position.amount
      constantKeys.push(key)
      continue
    }
    const points = (histories[position.type]?.points[position.id] ?? [])
      .filter(point => Number.isFinite(point.v) && point.v > 0)
      .sort((a, b) => a.t - b.t)
    if (points.length) series.push({ key, amount: position.amount, points })
    else missingKeys.push(key)
  }

  const coveredKeys = [...constantKeys, ...series.map(item => item.key)]
  const covered = new Set(coveredKeys)
  const valuation = options.valuation
  const total = valuation?.total ?? 0
  const coveredValue = valuation?.rows.reduce((sum, row) => sum + (covered.has(row.key) ? row.value ?? 0 : 0), 0) ?? 0
  const coveredShare = total > 0 ? coveredValue / total : (series.length ? 1 : 0)
  if (!series.length) return { points: [], coveredKeys: [], missingKeys, coveredShare: 0, gapCount: 0 }

  const times = Array.from(new Set(series.flatMap(item => item.points.map(point => point.t)))).sort((a, b) => a - b)
  const cursors = series.map(() => -1)
  const points: PortfolioHistoryPoint[] = []
  const fillForwardMs = Math.max(PORTFOLIO_FILL_FORWARD_MS, options.fillForwardMs ?? 0)
  let gapCount = 0
  for (const t of times) {
    let sum = constant
    let complete = true
    series.forEach((item, index) => {
      let cursor = cursors[index]!
      while (cursor + 1 < item.points.length && item.points[cursor + 1]!.t <= t) cursor++
      cursors[index] = cursor
      const point = cursor >= 0 ? item.points[cursor] : undefined
      if (!point || t - point.t > fillForwardMs) {
        complete = false
        return
      }
      sum += point.v * item.amount
    })
    if (complete) points.push({ t, v: sum })
    else gapCount++
  }
  return { points, coveredKeys, missingKeys, coveredShare, gapCount }
}

export function portfolioChange(points: PortfolioHistoryPoint[]): number | undefined {
  const first = points[0]?.v
  const last = points.at(-1)?.v
  if (!first || last === undefined || !Number.isFinite(first) || first <= 0) return undefined
  return ((last - first) / first) * 100
}
