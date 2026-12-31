import type { GggArbitrageCurrency, GggArbitrageReferenceRates, GggArbitrageRow, GggArbitrageWindow } from '~~/shared/types/poe'
import { median } from '~~/shared/utils/values'

export const ARBITRAGE_CURRENCIES: GggArbitrageCurrency[] = ['exalted', 'divine', 'chaos']
export const ARBITRAGE_WINDOWS: GggArbitrageWindow[] = [1, 3, 6, 12, 24]
export const ARBITRAGE_SORTS = ['excess', 'profit', 'volume', 'streak', 'gold', 'profitPerGold'] as const
export type ArbitrageSort = typeof ARBITRAGE_SORTS[number]
export const ARBITRAGE_VIEWS = ['simple', 'detail'] as const
export type ArbitrageView = typeof ARBITRAGE_VIEWS[number]
export const ARBITRAGE_PAGE_SIZE = 50

/** Settings of the page with their defaults; all of them live in the URL query. */
export interface ArbitrageSettings {
  base: GggArbitrageCurrency
  window: GggArbitrageWindow
  via: GggArbitrageCurrency | 'all'
  /** Minimum traded volume on both legs, in the base currency (0 = off). */
  minVolume: number
  /** Minimum direct price in the base currency (0 = off). */
  minPrice: number
  /** Maximum order ratio span on both legs (0 = off; legs without span never pass an active limit). */
  maxSpan: number
  /** Hide loops that probably cannot be repeated (see `arbitrageIssues`); otherwise they are only marked. */
  plausibleOnly: boolean
  /** Units each way must have traded in the window to count as plausible. */
  minUnits: number
  /** Hours of a day each way must have been traded in to count as plausible. */
  minHours: number
  /** Deviation from the typical value (percentage points) a window needs to count towards the streak. */
  streakMin: number
  /** Amount of the base currency used for the example cycles. */
  amount: number
  /** Maximum estimated gold fee of one example cycle (0 = off; rows without a known fee never pass an active limit). */
  maxGold: number
  /** Per row the smallest start amount whose loop works in whole units without losing much (see `autoLoopPlan`). */
  autoAmount: boolean
  /** Show the exact values next to the whole units. */
  showExact: boolean
  sort: ArbitrageSort
  view: ArbitrageView
  query: string
}

export const ARBITRAGE_DEFAULTS: ArbitrageSettings = {
  base: 'exalted',
  window: 3,
  via: 'all',
  minVolume: 500,
  minPrice: 1,
  maxSpan: 2,
  plausibleOnly: true,
  minUnits: 3,
  minHours: 12,
  streakMin: 5,
  amount: 100,
  maxGold: 0,
  autoAmount: true,
  showExact: false,
  sort: 'excess',
  view: 'simple',
  query: ''
}

type QueryValue = string | null | undefined | Array<string | null>

function single(value: QueryValue): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' && raw ? raw : undefined
}

function finiteIn(value: QueryValue, min: number, max: number): number | undefined {
  const raw = single(value)
  if (raw === undefined) return undefined
  const number = Number(raw)
  return Number.isFinite(number) && number >= min && number <= max ? number : undefined
}

function oneOf<T extends string | number>(value: QueryValue, options: readonly T[]): T | undefined {
  const raw = single(value)
  return options.find(option => String(option) === raw)
}

export function parseArbitrageQuery(query: Record<string, QueryValue>): ArbitrageSettings {
  const base = oneOf(query.base, ARBITRAGE_CURRENCIES) ?? ARBITRAGE_DEFAULTS.base
  const via = oneOf(query.via, ARBITRAGE_CURRENCIES)
  return {
    base,
    window: oneOf(query.window, ARBITRAGE_WINDOWS) ?? ARBITRAGE_DEFAULTS.window,
    via: via && via !== base ? via : 'all',
    minVolume: finiteIn(query.minVol, 0, 1e9) ?? ARBITRAGE_DEFAULTS.minVolume,
    minPrice: finiteIn(query.minPrice, 0, 1e9) ?? ARBITRAGE_DEFAULTS.minPrice,
    maxSpan: finiteIn(query.maxSpan, 0, 1000) ?? ARBITRAGE_DEFAULTS.maxSpan,
    plausibleOnly: single(query.plausible) !== '0',
    minUnits: finiteIn(query.minUnits, 0, 1e9) ?? ARBITRAGE_DEFAULTS.minUnits,
    minHours: finiteIn(query.minHours, 0, 24) ?? ARBITRAGE_DEFAULTS.minHours,
    streakMin: finiteIn(query.streak, 0, 100) ?? ARBITRAGE_DEFAULTS.streakMin,
    amount: finiteIn(query.amount, 0.01, 1e9) ?? ARBITRAGE_DEFAULTS.amount,
    maxGold: finiteIn(query.maxGold, 0, 1e12) ?? ARBITRAGE_DEFAULTS.maxGold,
    autoAmount: single(query.auto) !== '0',
    showExact: single(query.exact) === '1',
    sort: oneOf(query.sort, ARBITRAGE_SORTS) ?? ARBITRAGE_DEFAULTS.sort,
    view: oneOf(query.view, ARBITRAGE_VIEWS) ?? ARBITRAGE_DEFAULTS.view,
    query: single(query.q) ?? ''
  }
}

const QUERY_KEYS: Record<Exclude<keyof ArbitrageSettings, 'query' | 'autoAmount' | 'plausibleOnly' | 'showExact'>, string> = {
  base: 'base',
  window: 'window',
  via: 'via',
  minVolume: 'minVol',
  minPrice: 'minPrice',
  maxSpan: 'maxSpan',
  minUnits: 'minUnits',
  minHours: 'minHours',
  streakMin: 'streak',
  amount: 'amount',
  maxGold: 'maxGold',
  sort: 'sort',
  view: 'view'
}

/** Only values that differ from the defaults. */
export function arbitrageQuery(settings: ArbitrageSettings): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, name] of Object.entries(QUERY_KEYS) as Array<[keyof typeof QUERY_KEYS, string]>) {
    if (settings[key] !== ARBITRAGE_DEFAULTS[key]) out[name] = String(settings[key])
  }
  if (!settings.autoAmount) out.auto = '0'
  if (settings.showExact) out.exact = '1'
  if (!settings.plausibleOnly) out.plausible = '0'
  if (settings.query.trim()) out.q = settings.query.trim()
  return out
}

/** Filters behind "More filters". */
export const ARBITRAGE_EXTRA_FILTERS = ['minVolume', 'minPrice', 'maxSpan', 'minUnits', 'minHours', 'streakMin', 'maxGold'] as const

export function hasExtraFilters(settings: ArbitrageSettings): boolean {
  return ARBITRAGE_EXTRA_FILTERS.some(field => settings[field] !== ARBITRAGE_DEFAULTS[field])
}

function niceNumber(value: number): number {
  return value >= 1 ? Number(value.toPrecision(2)) : Number(value.toPrecision(1))
}

/** Amounts of the settings in another base currency (`rate` = its units per unit of the former one), rounded to short numbers. */
export function convertArbitrageAmounts(settings: Pick<ArbitrageSettings, 'minVolume' | 'minPrice' | 'amount'>, rate: number): Pick<ArbitrageSettings, 'minVolume' | 'minPrice' | 'amount'> {
  return {
    minVolume: settings.minVolume && niceNumber(settings.minVolume * rate),
    minPrice: settings.minPrice && niceNumber(settings.minPrice * rate),
    amount: Math.max(1, Math.round(niceNumber(settings.amount * rate)))
  }
}

export interface ArbitrageRow extends GggArbitrageRow {
  /**
   * Distance of the deviation from the median of the shown rows on the same detour (percentage points), signed in
   * loop direction: positive = the loop pays more than usual, negative = less.
   */
  excess: number
  /** The same for every window of the history (newest first, null without trades), always for the current loop direction. */
  excessHistory: Array<number | null>
  /** Consecutive windows, newest first, whose excess is beyond the streak limit in the same direction. */
  streak: number
  /** true: buy the item over the detour and sell it directly; false: buy it directly and sell it for the detour currency. Picked from the window rates. */
  buyViaDetour: boolean
  /** Rates of the example cycle: the newest hour when both ways were traded in it, else the window averages. */
  loopDirect: number
  loopIndirect: number
  /** The example cycle uses the newest hour. */
  usesLatest: boolean
  /** Larger change (percent, signed) of the two rates from the window average to the newest hour, null without newest rates. */
  drift: number | null
  /** Paper result of one cycle in the `buyViaDetour` direction, per 1 base currency (1.25 = +25 %, below 1 = loss at the newest rates). */
  cycleFactor: number
}

/** One item can appear once per detour currency. */
export function arbitrageRowKey(row: Pick<GggArbitrageRow, 'metadataId' | 'via'>): string {
  return `${row.metadataId}|${row.via}`
}

/** Main currency rates of the window and of the newest hour. */
export interface ArbitrageRates {
  window: GggArbitrageReferenceRates | null
  latest: GggArbitrageReferenceRates | null
}

/** From this change (percent) between window average and newest hour a row is marked as moving. */
const ARBITRAGE_DRIFT_LIMIT = 10

function latestDrift(row: GggArbitrageRow): number | null {
  if (!row.latest) return null
  const direct = (row.latest.direct / row.direct - 1) * 100
  const indirect = (row.latest.indirect / row.indirect - 1) * 100
  return Math.abs(direct) >= Math.abs(indirect) ? direct : indirect
}

export function hasMovingRates(row: Pick<ArbitrageRow, 'drift'>): boolean {
  return row.drift !== null && Math.abs(row.drift) > ARBITRAGE_DRIFT_LIMIT
}

/** Newest main currency rates when all three are known, else the window averages. */
export function newestMainRates(rates: ArbitrageRates): GggArbitrageReferenceRates | null {
  const latest = rates.latest
  return latest && latest.exaltedPerDivine && latest.chaosPerDivine && latest.exaltedPerChaos ? latest : rates.window
}

/** Direction of a row's loop, picked from the window rates. */
export function buysViaDetour(row: Pick<GggArbitrageRow, 'direct' | 'indirect'>): boolean {
  return row.direct >= row.indirect
}

export function medianOf(values: number[]): number | null {
  return values.length ? median(values) : null
}

export function routeMedians(rows: GggArbitrageRow[]): Map<GggArbitrageCurrency, number> {
  const out = new Map<GggArbitrageCurrency, number>()
  for (const currency of ARBITRAGE_CURRENCIES) {
    const median = medianOf(rows.filter(row => row.via === currency).map(row => row.deviation))
    if (median !== null) out.set(currency, median)
  }
  return out
}

/** Consecutive values (newest first) beyond the limit with the same sign as the first one. */
export function streakOf(values: Array<number | null>, limit: number): number {
  const first = values[0]
  if (first === undefined || first === null || Math.abs(first) <= limit) return 0
  let streak = 0
  for (const value of values) {
    if (value === null || Math.abs(value) <= limit || Math.sign(value) !== Math.sign(first)) break
    streak++
  }
  return streak
}

export type ArbitrageHistoryCell = 'better' | 'worse' | 'usual' | 'none'

/** How a window compares with what is usual, in loop direction. */
export function arbitrageHistoryCell(excess: number | null, limit: number): ArbitrageHistoryCell {
  if (excess === null) return 'none'
  if (Math.abs(excess) <= limit) return 'usual'
  return excess > 0 ? 'better' : 'worse'
}

/** Windows in a row in which the loop paid more than usual, negative for less. */
export function signedStreak(row: Pick<ArbitrageRow, 'streak' | 'excess'>): number {
  return row.excess < 0 ? -row.streak : row.streak
}

/**
 * Adds the derived values: excess over the median of the given rows per detour (so the general bias of the
 * averages drops out) in loop direction, the streak of that excess over the history and the paper result of one cycle. The window
 * decides about notability and direction, the cycle itself is valued at the newest hour.
 */
export function enrichArbitrageRows(rows: GggArbitrageRow[], streakMin: number): ArbitrageRow[] {
  const medians = routeMedians(rows)
  return rows.map((row) => {
    const median = medians.get(row.via) ?? 0
    const buyViaDetour = buysViaDetour(row)
    const loop = row.latest ?? row
    const excessOf = (deviation: number) => buyViaDetour ? deviation - median : median - deviation
    const excessHistory = row.history.map(value => value === null ? null : excessOf(value))
    return {
      ...row,
      excess: excessOf(row.deviation),
      excessHistory,
      streak: streakOf(excessHistory, streakMin),
      buyViaDetour,
      loopDirect: loop.direct,
      loopIndirect: loop.indirect,
      usesLatest: row.latest !== null,
      drift: latestDrift(row),
      cycleFactor: buyViaDetour ? loop.direct / loop.indirect : loop.indirect / loop.direct
    }
  })
}

export function arbitrageMinVolume(row: GggArbitrageRow): number {
  return Math.min(row.volumeDirect, row.volumeLeg)
}

export function filterArbitrageRows<T extends GggArbitrageRow>(rows: T[], settings: Pick<ArbitrageSettings, 'via' | 'minVolume' | 'minPrice' | 'maxSpan'>): T[] {
  return rows.filter((row) => {
    if (settings.via !== 'all' && row.via !== settings.via) return false
    if (settings.minVolume > 0 && arbitrageMinVolume(row) < settings.minVolume) return false
    if (settings.minPrice > 0 && row.direct < settings.minPrice) return false
    if (settings.maxSpan > 0) {
      if (row.spanDirect === null || row.spanLeg === null) return false
      if (row.spanDirect > settings.maxSpan || row.spanLeg > settings.maxSpan) return false
    }
    return true
  })
}

export function searchArbitrageRows<T extends GggArbitrageRow>(rows: T[], query: string): T[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return rows
  return rows.filter(row => row.name.toLowerCase().includes(needle) || (row.id ?? '').toLowerCase().includes(needle))
}

/** Gold the profit per cycle is related to: profit per `GOLD_PROFIT_UNIT` gold. */
export const GOLD_PROFIT_UNIT = 10000

export interface ArbitrageGold {
  /** Estimated gold fee of one example cycle, null when an item of the loop has no known fee. */
  gold: number | null
  /** Paper profit of the example cycle in the base currency per `GOLD_PROFIT_UNIT` gold, null without gold. */
  profitPerGold: number | null
}

export function profitPerGold(profit: number, gold: number | null): number | null {
  return gold !== null && gold > 0 ? profit / gold * GOLD_PROFIT_UNIT : null
}

/** Adds the gold fee of the example cycle and its paper profit per gold. */
export function addArbitrageGold<T extends ArbitrageRow>(rows: T[], goldOf: (row: T) => number | null, profitOf: (row: T) => number): Array<T & ArbitrageGold> {
  return rows.map((row) => {
    const gold = goldOf(row)
    return { ...row, gold, profitPerGold: profitPerGold(profitOf(row), gold) }
  })
}

export function filterArbitrageGold<T extends ArbitrageGold>(rows: T[], maxGold: number): T[] {
  if (!(maxGold > 0)) return rows
  return rows.filter(row => row.gold !== null && row.gold <= maxGold)
}

type SortableArbitrageRow = ArbitrageRow & Partial<ArbitrageGold> & { resultFactor?: number }

const SORT_VALUE: Record<ArbitrageSort, (row: SortableArbitrageRow) => number> = {
  excess: row => row.excess,
  profit: row => row.resultFactor ?? row.cycleFactor,
  volume: arbitrageMinVolume,
  streak: row => signedStreak(row) * 1000 + row.excess,
  gold: row => row.gold == null ? Number.NEGATIVE_INFINITY : -row.gold,
  profitPerGold: row => row.profitPerGold ?? Number.NEGATIVE_INFINITY
}

/** Largest value first (for `gold`: cheapest first), rows without a value last; ties by name. */
export function sortArbitrageRows<T extends SortableArbitrageRow>(rows: T[], sort: ArbitrageSort): T[] {
  const value = SORT_VALUE[sort]
  return [...rows].sort((a, b) => {
    const va = value(a)
    const vb = value(b)
    const diff = va === vb ? 0 : vb - va
    return diff || a.name.localeCompare(b.name)
  })
}

const FORWARD_RATES: Record<string, keyof GggArbitrageReferenceRates> = {
  'divine>exalted': 'exaltedPerDivine',
  'divine>chaos': 'chaosPerDivine',
  'chaos>exalted': 'exaltedPerChaos'
}

/** `to` per 1 `from` from the main currency rates of the window. */
export function mainRate(rates: GggArbitrageReferenceRates, from: GggArbitrageCurrency, to: GggArbitrageCurrency): number | null {
  if (from === to) return 1
  const forward = FORWARD_RATES[`${from}>${to}`]
  if (forward) return rates[forward]
  const reverse = FORWARD_RATES[`${to}>${from}`]
  const value = reverse ? rates[reverse] : null
  return value ? 1 / value : null
}

export type ArbitrageLoopStep
  = | { kind: 'currency', currency: GggArbitrageCurrency, amount: number }
    | { kind: 'item', amount: number }

/**
 * The full loop of a row for `amount` of the base currency, in the row's favourable direction:
 * base -> detour -> item -> base (buy over the detour) or base -> item -> detour -> base (buy directly).
 * Uses the main currency rate of the same period as the row's cycle rates for base <-> detour; null without it.
 */
export function arbitrageLoopSteps(row: ArbitrageRow, base: GggArbitrageCurrency, rates: ArbitrageRates, amount: number): ArbitrageLoopStep[] | null {
  const mainRates = row.usesLatest ? rates.latest : rates.window
  const detourPerBase = mainRates ? mainRate(mainRates, base, row.via) : null
  const { loopDirect: direct, loopIndirect: indirect } = row
  if (!detourPerBase || !(direct > 0) || !(indirect > 0)) return null
  if (row.buyViaDetour) {
    const items = amount / indirect
    return [
      { kind: 'currency', currency: base, amount },
      { kind: 'currency', currency: row.via, amount: amount * detourPerBase },
      { kind: 'item', amount: items },
      { kind: 'currency', currency: base, amount: items * direct }
    ]
  }
  const items = amount / direct
  return [
    { kind: 'currency', currency: base, amount },
    { kind: 'item', amount: items },
    { kind: 'currency', currency: row.via, amount: items * indirect * detourPerBase },
    { kind: 'currency', currency: base, amount: items * indirect }
  ]
}

export interface ArbitrageBreakEven {
  /** Highest price per item for which the loop does not end below its start, in the currency the item is bought with. */
  maxPrice: number
  /** The same limit as items per 1 of that currency. */
  minItems: number
  currency: GggArbitrageCurrency
}

/** Worst purchase for which the loop still returns its start (the other rates unchanged, without gold). */
export function arbitrageBreakEven(trades: Array<{ from: ArbitrageLoopStep, to: ArbitrageLoopStep }>): ArbitrageBreakEven | null {
  const purchase = trades.find(trade => trade.to.kind === 'item')
  const start = trades[0]?.from.amount ?? 0
  const end = trades.at(-1)?.to.amount ?? 0
  if (purchase?.from.kind !== 'currency' || !(purchase.to.amount > 0) || !(start > 0) || !(end > 0)) return null
  const maxPrice = purchase.from.amount / purchase.to.amount * (end / start)
  return { maxPrice, minItems: 1 / maxPrice, currency: purchase.from.currency }
}
