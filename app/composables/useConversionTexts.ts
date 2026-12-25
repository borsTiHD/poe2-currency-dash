import { directComparison } from '~/utils/conversion'
import { formatChange, formatRate, formatRateDisplay } from '~/utils/rates'
import type { PriceConversion } from '~~/shared/utils/priceOrigin'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'

export interface ConversionContext {
  itemName: string
  targetName: string
  /** Prices are shown as items per `amount` target units. */
  invert?: boolean
  amount?: number
}

/** Sentences behind the `≈` mark of converted prices. */
export function useConversionTexts() {
  const { t } = useI18n()

  function origin(conversion: PriceConversion, { itemName, targetName }: ConversionContext): string {
    return conversion.tradeCurrency
      ? t('conversion.from', { item: itemName, currency: TYPICAL_CURRENCY_META[conversion.tradeCurrency].name, target: targetName })
      : t('conversion.fromGeneric', { item: itemName, target: targetName })
  }

  function direct(conversion: PriceConversion, context: ConversionContext): string | null {
    const comparison = directComparison(conversion, context)
    if (comparison === undefined) return null
    if (comparison === null) return t('conversion.tooFew', { target: context.targetName })
    const unit = context.invert ? context.itemName : context.targetName
    // Below the smallest displayed rate the other direction is the readable one.
    if (formatRateDisplay(comparison.value) === '<0.1') {
      const other = context.invert ? context.targetName : context.itemName
      const amount = context.invert ? context.amount ?? 1 : 1
      const shown = context.invert ? conversion.rate : 1 / conversion.rate
      return t('conversion.directInverse', { unit, value: formatRate(amount / comparison.value), other, shown: formatRate(shown) })
    }
    return t('conversion.direct', { value: formatRateDisplay(comparison.value), unit, change: formatChange(comparison.percent) })
  }

  return { origin, direct }
}
