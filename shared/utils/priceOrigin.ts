import { TYPICAL_CURRENCY_ID_SET, type TypicalCurrencyId } from './typicalCurrencies'

/** Units of a main currency per 1 item, from trades against that currency. */
export type DirectRates = Partial<Record<TypicalCurrencyId, number>>

/** Where the price of an item comes from; empty when the source does not tell (uniques, poe2scout). */
export interface PriceOrigin {
  /** Main currency whose trades the price is calculated from. */
  tradeCurrency?: TypicalCurrencyId
  /** Rates in the other main currencies; missing entry = too few trades, no object = unknown. */
  directRates?: DirectRates
}

export interface PricedItem extends PriceOrigin {
  id: string
  primaryValue: number
}

/** A price in a currency the item is not priced in: converted with the rates of the main currencies. */
export interface PriceConversion {
  /** Currency the price was calculated in; null when only the target is priced in one (Divine Orb in another item). */
  tradeCurrency: TypicalCurrencyId | null
  /** Shown price, target units per 1 item. */
  rate: number
  /** Rate of the trades against the target, target units per 1 item; null = too few trades, undefined = unknown. */
  directRate?: number | null
}

/**
 * Exalted and Chaos Orbs are always priced against the Divine Orb, the reference of all other prices, whatever
 * currency most of their units are traded for. `source` is the main currency named by the price source.
 */
export function resolveTradeCurrency(id: string, source: string | undefined): TypicalCurrencyId | undefined {
  if (id === 'divine' || !source || !TYPICAL_CURRENCY_ID_SET.has(source)) return undefined
  return id === 'exalted' || id === 'chaos' ? 'divine' : source as TypicalCurrencyId
}

/** Null when the price comes straight from trades between the two, or when its origin is unknown. */
export function priceConversion(item: PricedItem, target: PricedItem): PriceConversion | null {
  if (item.id === target.id || item.tradeCurrency === target.id || target.tradeCurrency === item.id) return null
  if (!item.tradeCurrency && (item.id !== 'divine' || !target.tradeCurrency)) return null
  const conversion: PriceConversion = { tradeCurrency: item.tradeCurrency ?? null, rate: item.primaryValue / target.primaryValue }
  if (item.directRates && TYPICAL_CURRENCY_ID_SET.has(target.id)) conversion.directRate = item.directRates[target.id as TypicalCurrencyId] ?? null
  return conversion
}
