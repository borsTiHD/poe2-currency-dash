import type { PriceConversion } from '~~/shared/utils/priceOrigin'

/**
 * Rate of the direct trades in the displayed direction and how far it is from the shown price in percent.
 * Undefined when the source has no such rate at all, null when too little was traded directly.
 */
export function directComparison(
  { rate, directRate }: PriceConversion,
  options: { invert?: boolean, amount?: number } = {}
): { value: number, percent: number } | null | undefined {
  if (directRate === undefined || directRate === null) return directRate
  if (!(rate > 0) || !(directRate > 0)) return null
  const shown = options.invert ? (options.amount ?? 1) / rate : rate
  const value = options.invert ? (options.amount ?? 1) / directRate : directRate
  return { value, percent: (value / shown - 1) * 100 }
}
