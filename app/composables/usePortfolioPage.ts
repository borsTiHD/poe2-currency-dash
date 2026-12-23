import type { ExchangeApiResponse, ExchangeType, HistoryApiResponse, ItemListEntry } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, RANGE_MODES, TRACKED_ITEMS_TYPE, rangeModeToMs, type RangeMode } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { useExchange, useExchanges, useGggDrops, useHistories, useItemList, useLeagues } from '~/composables/usePoeApi'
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
  itemRarity,
  portfolioChange,
  portfolioKey,
  portfolioTypes,
  sortPortfolioRows,
  valuePortfolio,
  type PortfolioCategoryState,
  type PortfolioSort
} from '~/utils/portfolio'

const HOUR_MINUTES = 60

type PickerType = ExchangeType | 'all'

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

  const allowedTypes = computed(() => {
    return EXCHANGE_TYPES.filter(type => type === TRACKED_ITEMS_TYPE ? tradeEnabled.value : !demoTypes || demoTypes.has(type))
  })
  // Picker: searches the stored item list of all recorded categories, loaded on first use. A single category uses
  // the live exchange data instead (same cache key as everywhere else), which also covers unrecorded categories.
  const pickerType = ref<PickerType>('all')
  const pickerUsed = ref(false)
  const pickerAll = computed(() => pickerType.value === 'all')
  const itemListQuery = useItemList(league, computed(() => pickerAll.value && pickerUsed.value))
  const pickerCategory = computed<ExchangeType>(() => pickerType.value === 'all' ? 'Currency' : pickerType.value)
  const pickerExchange = useExchange(league, pickerCategory, computed(() => !pickerAll.value))
  const pickerItems = computed<ItemListEntry[]>(() => {
    if (pickerAll.value) {
      const allowed = new Set(allowedTypes.value)
      return (itemListQuery.currentData.value?.items ?? []).filter(item => allowed.has(item.type))
    }
    const data = pickerExchange.data.value
    if (!data || data.league !== league.value || data.type !== pickerType.value) return []
    return resolveLines(data).map(line => ({ type: line.type, id: line.id, name: line.name, image: line.image, baseType: line.baseType }))
  })
  const pickerOptions = computed(() => pickerItems.value
    .map(item => ({
      label: item.name,
      value: portfolioKey(item),
      itemType: item.type,
      itemId: item.id,
      description: [
        pickerAll.value ? t(`categories.${item.type}`) : null,
        item.baseType !== item.name ? item.baseType : null,
        rarityLabel(item)
      ].filter(Boolean).join(' · ') || undefined,
      image: item.image,
      avatar: item.image ? { src: item.image, alt: item.name, loading: 'lazy' as const } : undefined
    }))
    .sort((a, b) => compareText(a.label, b.label) || compareText(a.description ?? '', b.description ?? '')))
  /** Categories the search over all categories cannot find, because this server does not record them. */
  const unsearchableTypes = computed<ExchangeType[]>(() => {
    const items = itemListQuery.currentData.value?.items
    if (!pickerAll.value || !items) return []
    const known = new Set(items.map(item => item.type))
    return allowedTypes.value.filter(type => type !== TRACKED_ITEMS_TYPE && !known.has(type))
  })
  const categoryOptions = computed(() => [
    { label: t('portfolio.allCategories'), value: 'all' as PickerType },
    ...allowedTypes.value.map(type => ({ label: t(`categories.${type}`), value: type as PickerType }))
  ])

  function rarityLabel(item: { type: ExchangeType, id: string }): string | null {
    const rarity = itemRarity(item.type, item.id)
    return rarity ? t(`portfolio.rarity.${rarity}`) : null
  }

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
    pickerUsed,
    pickerLoading: computed(() => pickerAll.value ? itemListQuery.isLoading.value : pickerExchange.isLoading.value),
    pickerError: computed(() => pickerAll.value ? itemListQuery.isError.value : pickerExchange.isError.value),
    unsearchableTypes,
    rarityLabel,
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
