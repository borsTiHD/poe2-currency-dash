import type { ExchangeApiResponse, ExchangeType } from '~~/shared/types/poe'
import { DEFAULT_TARGET_ID } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS } from '~~/shared/utils/typicalCurrencies'
import { useCurrencyReference, useExchange, useExchanges } from '~/composables/usePoeApi'
import { isTypicalCurrencyId, type useDashboardSettings } from '~/composables/useDashboardSettings'
import { resolveLines, resolveTypicalCurrencyLines, type ResolvedLine } from '~/utils/rates'

/** Current prices of the dashboard: the main category, further ones of a free selection, and the comparison target. */
export function useDashboardPrices(settings: ReturnType<typeof useDashboardSettings>, options: {
  /** Category of the main query. */
  baseType: Ref<ExchangeType>
  /** Further categories of the free selection. */
  extraTypes: Ref<ExchangeType[]>
  /** The main category shows the provider's 7 day trend. */
  externalSparkline: Ref<boolean>
}) {
  const { league, type, allCategories, targetId: categoryTargetId, typicalTargetId, targetIdByType, settingsLoaded, setCategoryTargetFallback, clearCategoryTarget } = settings
  const { baseType, extraTypes, externalSparkline } = options

  const exchangeQuery = useExchange(league, baseType)
  const extraResults = useExchanges(league, extraTypes)
  const extraExchanges = computed(() => {
    const out: Partial<Record<ExchangeType, ExchangeApiResponse>> = {}
    extraTypes.value.forEach((extraType, index) => {
      const data = extraResults.value[index]?.data as ExchangeApiResponse | undefined
      if (data && data.league === league.value && data.type === extraType) out[extraType] = data
    })
    return out
  })
  const loadingTypes = computed(() => new Set<ExchangeType>([
    ...(exchangeQuery.isLoading.value ? [baseType.value] : []),
    ...extraTypes.value.filter((_, index) => extraResults.value[index]?.isLoading)
  ]))

  const exchangeData = computed(() => exchangeQuery.data.value)
  const currencyReference = useCurrencyReference(league, baseType, externalSparkline)
  const lines = computed<ResolvedLine[]>(() => {
    const data = exchangeData.value
    const base = data && data.type === baseType.value && data.league === league.value ? resolveLines(data, currencyReference.value) : []
    return allCategories.value ? [...base, ...Object.values(extraExchanges.value).flatMap(extra => resolveLines(extra, base.length ? data : undefined))] : base
  })

  const lineById = computed(() => {
    const map = new Map<string, ResolvedLine>()
    for (const l of lines.value) if (!map.has(l.id)) map.set(l.id, l)
    return map
  })

  const referenceLines = computed(() => {
    const data = exchangeData.value
    if (data && data.type === baseType.value && data.league === league.value) return resolveTypicalCurrencyLines(data, currencyReference.value)
    return resolveTypicalCurrencyLines(Object.values(extraExchanges.value)[0])
  })
  const referenceLineById = computed(() => {
    const map = new Map<string, ResolvedLine>()
    for (const line of referenceLines.value) map.set(line.id, line)
    return map
  })
  const targetId = computed<string>({
    get: () => allCategories.value ? typicalTargetId.value : categoryTargetId.value,
    set: (value) => {
      if (!allCategories.value) categoryTargetId.value = value
      else if (isTypicalCurrencyId(value)) typicalTargetId.value = value
    }
  })
  const targetLine = computed(() =>
    lineById.value.get(targetId.value) ?? referenceLineById.value.get(targetId.value)
  )

  /** Target price in the reference unit of a line's own category, with the 7 day trend of the currency line. */
  const targetByType = computed(() => {
    const out: Partial<Record<ExchangeType, ResolvedLine>> = {}
    const target = targetLine.value
    if (!target) return out
    for (const [extraType, data] of Object.entries(extraExchanges.value) as Array<[ExchangeType, ExchangeApiResponse]>) {
      const reference = resolveTypicalCurrencyLines(data).find(line => line.id === target.id)
      if (reference) out[extraType] = { ...target, primaryValue: reference.primaryValue }
    }
    return out
  })
  const targetFor = (line: ResolvedLine) => targetByType.value[line.type] ?? targetLine.value

  watchEffect(() => {
    if (!settingsLoaded.value || allCategories.value) return
    const list = lines.value
    if (!list.length) return
    if (lineById.value.has(targetId.value) || referenceLineById.value.has(targetId.value)) return
    const findLine = (id: string) => lineById.value.get(id) ?? referenceLineById.value.get(id)
    if (targetIdByType.value[type.value] && findLine(typicalTargetId.value)) {
      clearCategoryTarget()
      return
    }
    const fallback = [typicalTargetId.value, DEFAULT_TARGET_ID, ...TYPICAL_CURRENCY_IDS]
      .map(findLine)
      .find((line): line is ResolvedLine => Boolean(line))
      ?? list[0]
    if (fallback) setCategoryTargetFallback(fallback.id)
  })

  const exchangeFetching = computed(() => exchangeQuery.isFetching.value || extraResults.value.some(result => result.isFetching))
  const failedTypes = computed(() => extraTypes.value.filter((_, index) => extraResults.value[index]?.isError))

  return {
    exchangeQuery,
    exchangeData,
    exchangeFetching,
    extraExchanges,
    loadingTypes,
    failedTypes,
    lines,
    lineById,
    referenceLineById,
    targetId,
    targetLine,
    targetFor
  }
}
