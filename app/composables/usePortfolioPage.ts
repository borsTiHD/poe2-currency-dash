import type { ExchangeApiResponse, ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { RANGE_MODES, TRACKED_ITEMS_TYPE, rangeModeToMs, type RangeMode } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { useExchanges, useGggDrops, useHistories, useLeagues } from '~/composables/usePoeApi'
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useDemoMode } from '~/composables/useDemoMode'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useItemPicker } from '~/composables/useItemPicker'
import { usePortfolio } from '~/composables/usePortfolio'
import { useStashTabs } from '~/composables/useStashTabs'
import { compareText } from '~/utils/sort'
import {
  buildPortfolioHistory,
  findPortfolioDrops,
  portfolioChange,
  portfolioTypes,
  valuePortfolio,
  type PortfolioCategoryState
} from '~/utils/portfolio'
import { buildPortfolioTableRows, filterPortfolioRows, stashFilterCounts, type StashFilter } from '~/utils/portfolioTable'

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
  const portfolio = usePortfolio(league)
  const leaguesQuery = useLeagues()
  const range = ref<RangeMode>('7d')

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

  const picker = useItemPicker(league)

  const rows = computed(() => buildPortfolioTableRows(valuation.value.rows, {
    histories: histories.value,
    targetId: typicalTargetId.value,
    categoryLabel: type => t(`categories.${type}`),
    rarityLabel: picker.rarityLabel
  }))
  const search = ref('')
  const { leagues: stashLeagues } = useStashTabs()
  const stashRecords = computed(() => stashLeagues.value[league.value] ?? {})
  const stashFilters = computed(() => stashFilterCounts(valuation.value.rows, stashRecords.value))
  const chosenStash = ref<StashFilter>('all')
  const stashFilter = computed<StashFilter>({
    get: () => stashFilters.value.some(filter => filter.id === chosenStash.value) ? chosenStash.value : 'all',
    set: (value) => {
      chosenStash.value = value
    }
  })
  const filteredRows = computed(() => filterPortfolioRows(rows.value, stashRecords.value, { query: search.value, stash: stashFilter.value }))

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

  return {
    league,
    range,
    typicalTargetId,
    portfolio,
    types,
    rows,
    stashFilter,
    stashFilters,
    search,
    filteredRows,
    valuation,
    drops,
    exchangesLoading,
    history,
    historyChange,
    historyLoading,
    historyError,
    pickerType: picker.type,
    pickerOptions: picker.options,
    pickerUsed: picker.used,
    pickerLoading: picker.loading,
    pickerError: picker.error,
    unsearchableTypes: picker.unsearchableTypes,
    rarityLabel: picker.rarityLabel,
    categoryOptions: picker.categoryOptions,
    targetName,
    targetImage,
    targetOptions,
    leagueOptions,
    rangeOptions,
    leaguesQuery
  }
}
