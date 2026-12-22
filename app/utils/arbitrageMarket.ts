import type { GggArbitrageCurrency, GggArbitrageLeg, GggArbitrageResponse, GggArbitrageRow } from '~~/shared/types/poe'
import type { ArbitrageLoopStep, ArbitrageRow, ArbitrageSettings } from '~/utils/arbitrage'
import { buysViaDetour } from '~/utils/arbitrage'

/** Reasons why a loop probably cannot be repeated, most serious first. */
export const ARBITRAGE_ISSUES = ['noSupply', 'noBuyers', 'fewTrades', 'rareTrades', 'rateJump'] as const
export type ArbitrageIssue = typeof ARBITRAGE_ISSUES[number]

/** From this factor between the newest rate and the usual one of the last 24 hours a way counts as jumped. */
export const ARBITRAGE_RATE_JUMP_FACTOR = 1.5
const DAY_HOURS = 24

function jumped(leg: GggArbitrageLeg): boolean {
  if (leg.rateChange === null) return false
  const factor = 1 + leg.rateChange / 100
  return factor > ARBITRAGE_RATE_JUMP_FACTOR || factor < 1 / ARBITRAGE_RATE_JUMP_FACTOR
}

/**
 * Checks both ways of a row in the loop's direction: the item must be on offer where it is bought, buyers must
 * wait where it is sold, both ways need regular trades and a rate close to their usual one.
 */
export function arbitrageIssues(row: GggArbitrageRow, settings: Pick<ArbitrageSettings, 'minUnits' | 'minHours'>, statsHours: number): ArbitrageIssue[] {
  const { direct, detour } = row.legs
  const [buy, sell] = buysViaDetour(row) ? [detour, direct] : [direct, detour]
  const dayHours = Math.min(direct.hours, detour.hours) * DAY_HOURS / Math.max(1, Math.min(DAY_HOURS, statsHours))
  const found: Record<ArbitrageIssue, boolean> = {
    noSupply: buy.itemStock !== null && buy.itemStock[0] <= 0,
    noBuyers: sell.currencyStock !== null && sell.currencyStock[0] <= 0,
    fewTrades: Math.min(direct.units, detour.units) < settings.minUnits,
    rareTrades: dayHours < settings.minHours,
    rateJump: jumped(direct) || jumped(detour)
  }
  return ARBITRAGE_ISSUES.filter(issue => found[issue])
}

export function countArbitrageIssues(lists: Iterable<ArbitrageIssue[]>): Array<{ issue: ArbitrageIssue, count: number }> {
  const counts = new Map<ArbitrageIssue, number>()
  for (const list of lists) {
    for (const issue of list) counts.set(issue, (counts.get(issue) ?? 0) + 1)
  }
  return ARBITRAGE_ISSUES.flatMap(issue => counts.has(issue) ? [{ issue, count: counts.get(issue)! }] : [])
}

/** 0 = not enough on offer or no trades, 1 = more than half of an hour's trades, 2 = more than a tenth, 3 = easily absorbed. */
export type ArbitrageLiquidity = 0 | 1 | 2 | 3
const SHARE_LOW = 0.5
const SHARE_MEDIUM = 0.1

export interface ArbitrageStepMarket {
  kind: 'exchange' | 'buy' | 'sell'
  from: ArbitrageLoopStep
  to: ArbitrageLoopStep
  level: ArbitrageLiquidity
  /** Amount of the step relative to the trades of one hour (1 = a whole hour), null without trades. */
  share: number | null
  /** Traded units per hour of the item (or of the detour currency when two currencies are exchanged). */
  unitsPerHour: number
  /** The same volume in the base currency, null when the rate is unknown. */
  basePerHour: number | null
  /** Lowest/highest amount of the received side on offer in the newest hour. */
  stock: [number, number] | null
  hours: number
}

function liquidity(share: number | null, needed: number, stock: [number, number] | null): ArbitrageLiquidity {
  if (share === null || (stock && stock[1] < needed)) return 0
  if (share > SHARE_LOW || (stock && stock[0] < needed)) return 1
  return share > SHARE_MEDIUM ? 2 : 3
}

/** Factor that raises a loop with less than one item to one whole item, the smallest amount the exchange trades. */
export function wholeItemFactor(steps: ArbitrageLoopStep[]): number {
  const items = steps.find(step => step.kind === 'item')?.amount ?? 1
  return items > 0 && items < 1 ? 1 / items : 1
}

/** The three trades of a loop with the activity of the way each of them uses, for at least one whole item. */
export function arbitrageStepMarkets(
  row: ArbitrageRow,
  steps: ArbitrageLoopStep[],
  base: GggArbitrageCurrency,
  data: Pick<GggArbitrageResponse, 'mainLegs' | 'windowHours'>,
  basePerVia: number | null
): ArbitrageStepMarket[] {
  const factor = wholeItemFactor(steps)
  const scaled = steps.map(step => ({ ...step, amount: step.amount * factor }))
  const windowHours = data.windowHours
  return scaled.slice(1).flatMap((to, index) => {
    const from = scaled[index]!
    const item = from.kind === 'item' ? from : to.kind === 'item' ? to : null
    const currency = from.kind === 'item' ? to : from
    const isBase = currency.kind === 'currency' && currency.currency === base
    const leg = item ? (isBase ? row.legs.direct : row.legs.detour) : data.mainLegs[row.via]
    if (!leg) return []
    const self = item ?? (from.kind === 'currency' && from.currency === row.via ? from : to)
    const unitsPerHour = leg.units / windowHours
    const share = unitsPerHour > 0 ? self.amount / unitsPerHour : null
    const stock = to === self ? leg.itemStock : leg.currencyStock
    const volume = item ? (isBase ? row.volumeDirect : row.volumeLeg) / windowHours : basePerVia === null ? null : unitsPerHour * basePerVia
    return [{
      kind: from.kind === 'item' ? 'sell' : to.kind === 'item' ? 'buy' : 'exchange',
      from,
      to,
      level: liquidity(share, to.amount, stock),
      share,
      unitsPerHour,
      basePerHour: volume,
      stock,
      hours: leg.hours
    } satisfies ArbitrageStepMarket]
  })
}
