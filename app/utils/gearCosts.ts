import type { ExchangeApiResponse } from '~~/shared/types/poe'
import { QUICK_PICK_CURRENCY_IDS } from '~~/shared/types/constants'
import { resolveTypicalCurrencyPrimaryValues, TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { isFinitePositive } from '~~/shared/utils/values'
import type { GearCost } from './gearStore'
import { toTarget } from './rates'

export interface CostCurrency {
  id: string
  name: string
  /** Names the icon like the provider does, shown via `ItemIcon`. */
  image?: string
}

const icon = (name: string) => `https://assets.poe.ninja/poe2/items/stackablecurrency/${name}.webp`

/** Names of the quick picks, which are also the currencies most items are sold for. */
const META: Record<string, { name: string, image: string }> = {
  ...TYPICAL_CURRENCY_META,
  vaal: { name: 'Vaal Orb', image: icon('currencyvaal') },
  regal: { name: 'Regal Orb', image: icon('currencyupgrademagictorare') },
  alch: { name: 'Orb of Alchemy', image: icon('currencyupgradetorare') },
  transmute: { name: 'Orb of Transmutation', image: icon('currencyupgradetomagic') },
  annul: { name: 'Orb of Annulment', image: icon('annullorb') },
  mirror: { name: 'Mirror of Kalandra', image: icon('currencyduplicate') },
  aug: { name: 'Orb of Augmentation', image: icon('currencyaddmodtomagic') },
  chance: { name: 'Orb of Chance', image: icon('currencyupgradetounique') }
}

/** Other short names of an item text stay as they are. */
export function costCurrency(id: string): CostCurrency {
  return { id, ...(Object.hasOwn(META, id) ? META[id]! : { name: id }) }
}

/** Currencies to choose from; `current` is offered even when it is not one of the usual ones. */
export function costCurrencies(current?: string): CostCurrency[] {
  const usual = ['divine', 'exalted', 'chaos']
  const ids = [...usual, ...QUICK_PICK_CURRENCY_IDS.filter(id => !usual.includes(id))]
  return [...ids, ...(current && !ids.includes(current) ? [current] : [])].map(costCurrency)
}

// Comparing costs

/** Value of one unit per currency, all in the same reference. Empty while there are no prices. */
export type CostRates = ReadonlyMap<string, number>

/** Rates of today from the `Currency` exchange of a league. */
export function costRates(exchange: Pick<ExchangeApiResponse, 'core' | 'lines'> | undefined): CostRates {
  if (!exchange) return new Map()
  const values = [...Object.entries(resolveTypicalCurrencyPrimaryValues(exchange.core)), ...exchange.lines.map(({ id, primaryValue }) => [id, primaryValue] as const)]
  return new Map(values.filter(([, value]) => isFinitePositive(value)))
}

/** `null` when a rate is missing: a cost is never estimated. */
export function convertCost({ amount, currency }: GearCost, unit: string, rates: CostRates): number | null {
  if (currency === unit) return amount
  const rate = toTarget(rates.get(currency) ?? 0, rates.get(unit) ?? 0)
  return rate === null ? null : amount * rate
}

/**
 * Currency to show these costs in: their own one when it is the same for all, else `preferred`. When that would only
 * give fractions, the next smaller one of the main currencies. Undefined without costs or rates.
 */
export function costUnit(costs: GearCost[], rates: CostRates, preferred: string): string | undefined {
  const [first] = costs
  if (first && costs.every(({ currency }) => currency === first.currency)) return first.currency
  const smaller = TYPICAL_CURRENCY_IDS.filter(id => id !== preferred && (rates.get(id) ?? 0) < (rates.get(preferred) ?? 0))
    .sort((a, b) => rates.get(b)! - rates.get(a)!)
  const units = [preferred, ...smaller].filter(id => rates.has(id))
  return first && (units.find(unit => costs.some(cost => (convertCost(cost, unit, rates) ?? 0) >= 1)) ?? units.at(-1))
}

/** Currencies nobody can convert, while there are rates for others. */
function unknownCurrencies(costs: GearCost[], rates: CostRates): string[] {
  const currencies = [...new Set(costs.map(({ currency }) => currency))]
  return rates.size && currencies.length > 1 ? currencies.filter(currency => !rates.has(currency)) : []
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
/** The costs in one currency, `null` when one of them has no rate. */
function valuesIn(unit: string | undefined, costs: GearCost[], rates: CostRates): number[] | null {
  const values = unit ? costs.map(cost => convertCost(cost, unit, rates)) : [null]
  return values.every(value => value !== null) ? values : null
}

export interface CostSum {
  /** Sum per currency, the most valuable first; currencies without a rate come last. */
  parts: GearCost[]
  /** All of it in one currency; missing when a rate is. */
  total?: GearCost
  /** The total was converted with the rates of today. */
  converted: boolean
  unknown: string[]
}

export function sumCosts(costs: GearCost[], rates: CostRates, preferred: string): CostSum {
  const amounts = new Map<string, number>()
  for (const { amount, currency } of costs) amounts.set(currency, (amounts.get(currency) ?? 0) + amount)
  const valueOf = ({ amount, currency }: GearCost) => amount * (rates.get(currency) ?? 0)
  const parts = [...amounts].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => valueOf(b) - valueOf(a))
  const unit = costUnit(parts, rates, preferred)
  const values = valuesIn(unit, parts, rates)
  return {
    parts,
    ...(values ? { total: { amount: sum(values), currency: unit! } } : {}),
    converted: Boolean(values) && parts.length > 1,
    unknown: unknownCurrencies(parts, rates)
  }
}

export interface CostComparison {
  /** Everything that goes; missing like the others when a cost or a rate is not known. */
  before?: GearCost
  after?: GearCost
  /** What the new item costs more, negative when it costs less. */
  difference?: GearCost
  /** At least one of the amounts was converted with the rates of today. */
  converted: boolean
  unknown: string[]
}

/** Costs of the items that go and of the new one in the same currency. Nothing is filled in for a missing cost or rate. */
export function compareCosts(before: Array<GearCost | undefined>, after: GearCost | undefined, rates: CostRates, preferred: string): CostComparison {
  const known = before.filter(cost => cost !== undefined)
  if (!after || !known.length || known.length < before.length) return { converted: false, unknown: [] }
  const costs = [...known, after]
  const unit = costUnit(costs, rates, preferred)
  const values = valuesIn(unit, costs, rates)
  if (!unit || !values) return { converted: false, unknown: unknownCurrencies(costs, rates) }
  const inUnit = (amount: number): GearCost => ({ amount, currency: unit })
  const [old, next] = [sum(values.slice(0, -1)), values.at(-1)!]
  return { before: inUnit(old), after: inUnit(next), difference: inUnit(next - old), converted: costs.some(({ currency }) => currency !== unit), unknown: [] }
}
