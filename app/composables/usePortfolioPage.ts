import type { ExchangeApiResponse, ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, RANGE_MODES, TRACKED_ITEMS_TYPE, rangeModeToMs, type RangeMode } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { useExchange, useExchanges, useGggDrops, useHistories, useLeagues } from '~/composables/usePoeApi'
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useDemoMode } from '~/composables/useDemoMode'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { usePortfolio } from '~/composables/usePortfolio'
import demoFixtureIndex from '~/demo/fixture/index.json'
import { resolveLines } from '~/utils/rates'
import { compareText } from '~/utils/sort'
import {
  buildPortfolioHistory,
  findPortfolioDrops,
  portfolioChange,
  portfolioTypes,
  sortPortfolioRows,
  valuePortfolio,
  type PortfolioCategoryState,
  type PortfolioSort
} from '~/utils/portfolio'

const HOUR_MINUTES = 60

function resolutionFor(range: RangeMode): number {
  if (range === '24h' || range === '3d' || range === '7d') return HOUR_MINUTES
  if (range === '30d') return 4 * HOUR_MINUTES
  return 12 * HOUR_MINUTES
}

export function usePortfolioPage() {
  const { t } = useI18n()
  const { league, typicalTargetId, settingsLoaded } = useDashboardSettings()
  const { demoMode, demoSeed, demoBuild } = useDemoMode()
  const { tradeEnabled, gggExchangeEnabled } = useAppFeatures()
  const demoTypes = demoBuild ? new Set<string>(demoFixtureIndex.types) : null
  const portfolio = usePortfolio(league)
  const leaguesQuery = useLeagues()
  const range = ref<RangeMode>('7d')
  const sort = ref<PortfolioSort>('value')

  watchEffect(() => {
    if (!settingsLoaded.value) return
    const leagues = leaguesQuery.data.value
    if (!leagues?.length) return
    if (league.value && leagues.some(l => l.name === league.value)) return
    const current = leagues.filter(l => l.isCurrent)
    const preferred = current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0] ?? leagues[0]
    league.value = preferred?.name ?? ''
  })

  const visiblePositions = computed(() => portfolio.positions.value
    .filter(position => position.type !== TRACKED_ITEMS_TYPE || tradeEnabled.value))
  const types = computed(() => portfolioTypes(visiblePositions.value))

  const exchangeResults = useExchanges(league, types)
  const exchanges = computed(() => {
    const out: Partial<Record<ExchangeType, ExchangeApiResponse>> = {}
    types.value.forEach((type, index) => {
      const data = exchangeResults.value[index]?.data as ExchangeApiResponse | undefined
      if (data && data.league === league.value && data.type === type) out[type] = data
    })
    return out
  })
  const categories = computed(() => {
    const out: Partial<Record<ExchangeType, PortfolioCategoryState>> = {}
    types.value.forEach((type, index) => {
      const result = exchangeResults.value[index]
      out[type] = {
        exchange: exchanges.value[type],
        loading: Boolean(result?.isLoading) || !league.value,
        error: Boolean(result?.isError)
      }
    })
    return out
  })

  const valuation = computed(() => valuePortfolio(visiblePositions.value, categories.value, typicalTargetId.value))
  const rows = computed(() => sortPortfolioRows(valuation.value.rows, sort.value))
  const exchangesLoading = computed(() => types.value.some(type => categories.value[type]?.loading))

  const dropsQuery = useGggDrops(league, computed(() => gggExchangeEnabled.value && !demoBuild && visiblePositions.value.length > 0))
  const drops = computed(() => {
    const data = dropsQuery.currentData.value
    return data ? findPortfolioDrops(valuation.value.rows, data.drops) : null
  })

  const idsByType = computed(() => {
    const out: Partial<Record<ExchangeType, string[]>> = {}
    for (const position of visiblePositions.value) {
      if (position.id === typicalTargetId.value) continue
      ;(out[position.type] ??= []).push(position.id)
    }
    return out
  })
  const historyTypes = computed(() => types.value.filter(type => (idsByType.value[type]?.length ?? 0) > 0))
  const since = ref<number | null>(null)
  watchEffect(() => {
    const ms = rangeModeToMs(range.value)
    since.value = ms === null ? null : Math.floor((Date.now() - ms) / 60_000) * 60_000
  })
  const resolutionMinutes = computed(() => resolutionFor(range.value))
  const historyResults = useHistories({
    league,
    types: historyTypes,
    idsByType,
    target: typicalTargetId,
    since,
    resolutionMinutes,
    demo: demoMode,
    demoSeed,
    demoExchanges: exchanges
  })
  const histories = computed(() => {
    const out: Partial<Record<ExchangeType, HistoryApiResponse>> = {}
    historyTypes.value.forEach((type, index) => {
      const data = historyResults.value[index]?.data as HistoryApiResponse | undefined
      if (data && data.league === league.value && data.type === type && data.target === typicalTargetId.value) out[type] = data
    })
    return out
  })
  const historyLoading = computed(() => historyResults.value.some(result => result.isLoading))
  const historyError = computed(() => historyResults.value.some(result => result.isError))
  const history = computed(() => buildPortfolioHistory(visiblePositions.value, histories.value, {
    targetId: typicalTargetId.value,
    valuation: valuation.value,
    fillForwardMs: resolutionMinutes.value * 60_000
  }))
  const historyChange = computed(() => portfolioChange(history.value.points))

  // Picker: one extra exchange query for the category being added from (same cache key as everywhere else).
  const allowedTypes = computed(() => {
    return EXCHANGE_TYPES.filter(type => type === TRACKED_ITEMS_TYPE ? tradeEnabled.value : !demoTypes || demoTypes.has(type))
  })
  const pickerType = ref<ExchangeType>('Currency')
  const pickerExchange = useExchange(league, pickerType)
  const pickerOptions = computed(() => {
    const data = pickerExchange.data.value
    if (!data || data.league !== league.value || data.type !== pickerType.value) return []
    return resolveLines(data)
      .map(line => ({
        label: line.name,
        value: line.id,
        description: line.baseType,
        image: line.image,
        avatar: line.image ? { src: line.image, alt: line.name } : undefined
      }))
      .sort((a, b) => compareText(a.label, b.label))
  })
  const categoryOptions = computed(() => allowedTypes.value.map(type => ({ label: t(`categories.${type}`), value: type })))

  const targetName = computed(() => TYPICAL_CURRENCY_META[typicalTargetId.value].name)
  const targetImage = computed(() => TYPICAL_CURRENCY_META[typicalTargetId.value].image)
  const targetOptions = computed(() => TYPICAL_CURRENCY_IDS.map(id => ({
    label: TYPICAL_CURRENCY_META[id].name,
    value: id as TypicalCurrencyId,
    avatar: { src: TYPICAL_CURRENCY_META[id].image, alt: TYPICAL_CURRENCY_META[id].name }
  })))
  const leagueOptions = computed(() =>
    (leaguesQuery.data.value ?? [])
      .map(l => ({ label: l.isCurrent ? t('common.currentLeague', { name: l.name }) : l.name, value: l.name }))
      .sort((a, b) => compareText(a.value, b.value))
  )
  const rangeOptions = computed(() => RANGE_MODES.map((value: RangeMode) => ({
    label: t(`portfolio.ranges.${value}`),
    value
  })))
  const sortOptions = computed(() => [
    { label: t('portfolio.sortValue'), value: 'value' as PortfolioSort },
    { label: t('portfolio.sortCategory'), value: 'category' as PortfolioSort },
    { label: t('portfolio.sortName'), value: 'name' as PortfolioSort }
  ])

  return {
    league,
    range,
    sort,
    typicalTargetId,
    portfolio,
    types,
    rows,
    valuation,
    drops,
    exchangesLoading,
    history,
    historyChange,
    historyLoading,
    historyError,
    pickerType,
    pickerOptions,
    pickerLoading: computed(() => pickerExchange.isLoading.value),
    categoryOptions,
    targetName,
    targetImage,
    targetOptions,
    leagueOptions,
    rangeOptions,
    sortOptions,
    leaguesQuery
  }
}
