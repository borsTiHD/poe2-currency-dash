import type { GggArbitrageCurrency, GggArbitrageReferenceRates } from '~~/shared/types/poe'
import type { GoldTrade } from '~~/shared/utils/goldFees'
import { sumGoldFees } from '~~/shared/utils/goldFees'
import { knownTradeGoldFee } from '~~/shared/utils/goldFeeTable'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { arbitrageLoopSteps, mainRate, profitPerGold } from '~/utils/arbitrage'
import type { ArbitrageGold, ArbitrageLoopStep, ArbitrageRates, ArbitrageRow } from '~/utils/arbitrage'

/** Units received per 1 unit given for the three trades of a loop. */
export type LoopRates = [number, number, number]

/** A plan may lose this much of the exact result (1 = 100 percentage points) to whole units and still counts as fitting. */
export const LOOP_PLAN_TOLERANCE = 0.02
/** The search looks at plans up to this many times the smallest possible one. */
const MAX_PLAN_FACTOR = 20
const MAX_PLANS = 500

export interface LoopPlanTrade {
  give: number
  get: number
  /** What the rate gives for `give` before rounding down to whole units. */
  exact: number
  /** Units of `get` the next trade does not need; they stay with the player. */
  rest: number
}

/** A loop in whole units, the only amounts the exchange takes. */
export interface LoopPlan {
  start: number
  end: number
  trades: [LoopPlanTrade, LoopPlanTrade, LoopPlanTrade]
  /** Result of the whole units, 0.25 = +25 % (rests are not counted). */
  gain: number
  /** Result at the same rates with fractions. */
  exactGain: number
  /** Cost of the rests in the start currency. */
  restValue: number
}

const slack = (value: number) => 1e-9 + value * 1e-12
const down = (value: number) => Math.floor(value + slack(value))
const up = (value: number) => Math.ceil(value - slack(value))

function validRates(rates: LoopRates): boolean {
  return rates.every(rate => Number.isFinite(rate) && rate > 0)
}

/**
 * The best a start amount can do in whole units. Every trade is rounded down (nobody has to give more than the
 * rate says) and the start is lowered to what the result really needs. Null when the amount does not even return 1.
 */
export function wholeLoopPlan(rates: LoopRates, amount: number): LoopPlan | null {
  if (!validRates(rates) || !(amount >= 1)) return null
  const [first, second, third] = rates
  const end = down(down(down(down(amount) * first) * second) * third)
  if (end < 1) return null
  const lastGive = up(end / third)
  const start = up(up(lastGive / second) / first)
  const bought = down(start * first)
  const received = down(bought * second)
  const secondGive = up(received / second)
  const trades: LoopPlan['trades'] = [
    { give: start, get: bought, exact: start * first, rest: bought - secondGive },
    { give: secondGive, get: received, exact: secondGive * second, rest: received - lastGive },
    { give: lastGive, get: end, exact: lastGive * third, rest: 0 }
  ]
  return {
    start,
    end,
    trades,
    gain: end / start - 1,
    exactGain: first * second * third - 1,
    restValue: trades[0].rest / first + trades[1].rest / (first * second)
  }
}

/** Points lost to whole units (1 = 100 percentage points). */
export function loopPlanLoss(plan: LoopPlan): number {
  return plan.exactGain - plan.gain
}

function fits(plan: LoopPlan): boolean {
  return loopPlanLoss(plan) <= LOOP_PLAN_TOLERANCE
}

/** Counts in the most valuable thing of the loop: its whole units decide which amounts are worth looking at. */
function coarsestStep(rates: LoopRates): { perStart: number, planOf: (units: number) => LoopPlan | null } {
  const [first, second] = rates
  const perStart = Math.min(1, first, first * second)
  return {
    perStart,
    planOf: (units) => {
      if (perStart === 1) return wholeLoopPlan(rates, units)
      if (perStart === first) return wholeLoopPlan(rates, up(units / first))
      return wholeLoopPlan(rates, up(up(units / second) / first))
    }
  }
}

function firstPlan(rates: LoopRates): LoopPlan | null {
  if (!validRates(rates)) return null
  const { planOf } = coarsestStep(rates)
  for (let units = 1; units <= MAX_PLANS; units++) {
    const plan = planOf(units)
    if (plan) return plan
  }
  return null
}

/** Smallest plan that loses at most `LOOP_PLAN_TOLERANCE` to whole units, else the best one within the search limit. */
export function autoLoopPlan(rates: LoopRates): LoopPlan | null {
  const smallest = firstPlan(rates)
  if (!smallest || fits(smallest)) return smallest
  const { planOf } = coarsestStep(rates)
  let best = smallest
  for (let units = 1; units <= MAX_PLANS; units++) {
    const plan = planOf(units)
    if (!plan) continue
    if (plan.start > smallest.start * MAX_PLAN_FACTOR) break
    if (fits(plan)) return plan
    if (plan.gain > best.gain) best = plan
  }
  return best
}

/** Plan for a typed amount; amounts that are too small get the smallest possible plan. */
export function loopPlanFor(rates: LoopRates, amount: number): LoopPlan | null {
  return wholeLoopPlan(rates, amount) ?? firstPlan(rates)
}

/** Next larger (1) or smaller (-1) fitting plan; without one the best plan on that side, null at the end. */
export function nextLoopPlan(rates: LoopRates, start: number, direction: 1 | -1): LoopPlan | null {
  if (!validRates(rates)) return null
  const { perStart, planOf } = coarsestStep(rates)
  const from = Math.max(1, Math.round(start * perStart) - direction)
  let best: LoopPlan | null = null
  for (let units = from, seen = 0; units >= 1 && seen < MAX_PLANS; units += direction, seen++) {
    const plan = planOf(units)
    if (!plan || (plan.start - start) * direction <= 0) continue
    if (direction === 1 && best && plan.start > start * MAX_PLAN_FACTOR) break
    if (fits(plan)) return plan
    if (!best || plan.gain > best.gain) best = plan
  }
  return best
}

export interface ArbitrageTrade {
  from: ArbitrageLoopStep
  to: ArbitrageLoopStep
}

export function arbitrageTrades(steps: ArbitrageLoopStep[]): ArbitrageTrade[] {
  return steps.slice(1).map((to, index) => ({ from: steps[index]!, to }))
}

/** The trades of a plan; `steps` only names what each step is. */
export function planTrades(steps: ArbitrageLoopStep[], plan: LoopPlan): ArbitrageTrade[] {
  return arbitrageTrades(steps).map((trade, index) => ({
    from: { ...trade.from, amount: plan.trades[index]!.give },
    to: { ...trade.to, amount: plan.trades[index]!.get }
  }))
}

export type PlannedArbitrageRow = ArbitrageRow & {
  /** The loop for 1 base currency with fractions, null without main currency rates. */
  unitSteps: ArbitrageLoopStep[] | null
  loopRates: LoopRates | null
  /** Null when the amount is too small for whole units (or rates are missing). */
  plan: LoopPlan | null
  startAmount: number
  /** Result per 1 base currency as shown: in whole units, or with fractions without a plan. */
  resultFactor: number
}

/** Adds the loop in whole units, for one amount or (`null`) the best fitting amount of every row. */
export function planArbitrageRows(rows: ArbitrageRow[], base: GggArbitrageCurrency, rates: ArbitrageRates, amount: number | null): PlannedArbitrageRow[] {
  return rows.map((row) => {
    const unitSteps = arbitrageLoopSteps(row, base, rates, 1)
    const loopRates = unitSteps ? arbitrageTrades(unitSteps).map(({ from, to }) => to.amount / from.amount) as LoopRates : null
    const plan = loopRates ? (amount === null ? autoLoopPlan(loopRates) : wholeLoopPlan(loopRates, amount)) : null
    return {
      ...row,
      unitSteps,
      loopRates,
      plan,
      startAmount: plan?.start ?? amount ?? 1,
      resultFactor: plan ? plan.end / plan.start : row.cycleFactor
    }
  })
}

/** Trades of a row for a plan, or with fractions for its start amount without one. */
export function rowTrades(row: Pick<PlannedArbitrageRow, 'unitSteps' | 'startAmount'>, plan: LoopPlan | null): ArbitrageTrade[] {
  if (!row.unitSteps) return []
  return plan ? planTrades(row.unitSteps, plan) : arbitrageTrades(row.unitSteps.map(step => ({ ...step, amount: step.amount * row.startAmount })))
}

export function tradesForGold(itemName: string, trades: ArbitrageTrade[]): GoldTrade[] {
  const entry = (step: ArbitrageLoopStep) => ({ name: step.kind === 'item' ? itemName : TYPICAL_CURRENCY_META[step.currency].name, amount: step.amount })
  return trades.map(({ from, to }) => ({ give: entry(from), get: entry(to) }))
}

/** Gold fee of all trades, null without trades or when a fee is unknown. */
export function tradesGold(itemName: string, trades: ArbitrageTrade[]): number | null {
  return trades.length ? sumGoldFees(tradesForGold(itemName, trades).map(knownTradeGoldFee)).byReceived : null
}

/** What a visitor changed for a single loop. */
export interface LoopChange {
  amount: number | null
  rates: [number | null, number | null, number | null]
}

export interface CustomLoop extends LoopChange {
  /** Loop direction the values were entered for; they do not fit the other one. */
  buyViaDetour: boolean
}

/** The change with `next` applied, null when nothing differs from the averages any more. */
export function changeLoop(current: LoopChange | undefined, next: Partial<LoopChange>): LoopChange | null {
  const change: LoopChange = { amount: current?.amount ?? null, rates: current?.rates ?? [null, null, null], ...next }
  return change.amount === null && change.rates.every(rate => rate === null) ? null : change
}

export function customLoopRates(rates: LoopRates, change: LoopChange | undefined): LoopRates {
  return change ? rates.map((rate, index) => change.rates[index] ?? rate) as LoopRates : rates
}

export interface ResolvedLoop {
  rates: LoopRates
  /** Plan for the amount, null when it is too small for whole units. */
  plan: LoopPlan | null
  /** Always a plan in whole units if the rates allow one; falls back to the automatic amount. */
  detail: LoopPlan | null
}

/** Plan of a loop for the visitor's change, one example amount or (`null`) the best fitting amount. */
export function resolveLoop(average: LoopRates, change: LoopChange | undefined, amount: number | null): ResolvedLoop {
  const rates = customLoopRates(average, change)
  const typed = change?.amount ?? null
  const plan = typed !== null ? loopPlanFor(rates, typed) : amount === null ? autoLoopPlan(rates) : wholeLoopPlan(rates, amount)
  const detail = plan ?? autoLoopPlan(rates)
  return { rates, plan: change ? detail : plan, detail }
}

export type ArbitrageLoopRow = PlannedArbitrageRow & ArbitrageGold

export interface ShownLoop {
  rates: LoopRates | null
  /** Plan of the row, null when its amount is too small for whole units. */
  plan: LoopPlan | null
  /** Plan of the detail row, always in whole units. */
  detail: LoopPlan | null
  trades: ArbitrageTrade[]
  start: number
  factor: number
  exactFactor: number
  gold: number | null
  profitPerGold: number | null
}

/** The loop of a row as shown, with the visitor's change and one example amount or (`null`) the best fitting amount. */
export function shownLoop(row: ArbitrageLoopRow, custom: LoopChange | undefined, amount: number | null): ShownLoop {
  const loop = row.loopRates ? resolveLoop(row.loopRates, custom, amount) : null
  const plan = loop?.plan ?? null
  const trades = rowTrades(row, plan)
  const start = plan?.start ?? row.startAmount
  const factor = plan ? plan.end / plan.start : row.cycleFactor
  const gold = custom ? tradesGold(row.name, trades) : row.gold
  return {
    rates: loop?.rates ?? null,
    plan,
    detail: loop?.detail ?? null,
    trades,
    start,
    factor,
    exactFactor: plan ? plan.exactGain + 1 : row.cycleFactor,
    gold,
    profitPerGold: custom ? profitPerGold(start * (factor - 1), gold) : row.profitPerGold
  }
}

/** Rates of the loop start -> second -> third -> start between the main currencies, null when one is missing. */
export function mainLoopRates(rates: GggArbitrageReferenceRates, path: readonly [GggArbitrageCurrency, GggArbitrageCurrency, GggArbitrageCurrency, GggArbitrageCurrency]): LoopRates | null {
  const values = path.slice(1).map((to, index) => mainRate(rates, path[index]!, to))
  return values.every(value => value !== null) ? values as LoopRates : null
}
