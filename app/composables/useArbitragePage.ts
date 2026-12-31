import type { LocationQuery } from 'vue-router'
import { useGggArbitrage } from '~/composables/usePoeApi'
import {
  ARBITRAGE_DEFAULTS,
  addArbitrageGold,
  arbitrageQuery,
  arbitrageRowKey,
  convertArbitrageAmounts,
  enrichArbitrageRows,
  filterArbitrageGold,
  filterArbitrageRows,
  hasExtraFilters,
  mainRate,
  newestMainRates,
  parseArbitrageQuery,
  searchArbitrageRows,
  signedStreak,
  sortArbitrageRows
} from '~/utils/arbitrage'
import type { ArbitrageRates, ArbitrageSettings } from '~/utils/arbitrage'
import { arbitrageIssues, countArbitrageIssues } from '~/utils/arbitrageMarket'
import { planArbitrageRows, rowTrades, tradesGold } from '~/utils/arbitragePlan'
import { formatShortDateTime } from '~/utils/dateTime'
import { queryString } from '~/utils/query'

/** Settings in the URL, the evaluated loops and the texts about their time window. */
export function useArbitragePage() {
  const { t, locale } = useI18n()
  const { league, settingsLoaded } = useDashboardSettings()
  const { gggExchangeEnabled, loaded: featuresLoaded } = useAppFeatures()

  const settings = ref<ArbitrageSettings>({ ...ARBITRAGE_DEFAULTS })
  const showFilters = ref(false)

  function readQuery(query: LocationQuery) {
    settings.value = parseArbitrageQuery(query)
    league.value = queryString(query.league) || league.value
    showFilters.value = hasExtraFilters(settings.value)
  }

  const { queryApplied } = useQuerySync({
    settingsLoaded,
    read: readQuery,
    write: () => ({ ...(league.value ? { league: league.value } : {}), ...arbitrageQuery(settings.value) })
  })
  const { leaguesQuery, leagueOptions } = useLeagueSelection(league, queryApplied)

  const base = computed(() => settings.value.base)
  const windowHours = computed(() => settings.value.window)
  const enabled = computed(() => queryApplied.value && gggExchangeEnabled.value)
  const loopsQuery = useGggArbitrage(league, base, windowHours, enabled)
  const data = computed(() => loopsQuery.currentData.value)
  const failed = computed(() => Boolean(loopsQuery.error.value))
  const loading = computed(() => !data.value && !failed.value)
  const rates = computed<ArbitrageRates>(() => ({ window: data.value?.reference ?? null, latest: data.value?.latestReference ?? null }))
  const lastRates = ref(newestMainRates(rates.value))
  watch(rates, (value) => {
    const newest = newestMainRates(value)
    if (newest) lastRates.value = newest
  })

  // Only for another base currency in the same settings: a reset or the URL replaces them with values that already fit.
  watch([settings, base], ([current, next], [former, previous]) => {
    if (current !== former) return
    if (settings.value.via === next) settings.value.via = 'all'
    const rate = lastRates.value ? mainRate(lastRates.value, previous, next) : null
    if (rate && queryApplied.value) Object.assign(settings.value, convertArbitrageAmounts(settings.value, rate))
  })

  const qualityRows = computed(() => filterArbitrageRows(data.value?.rows ?? [], settings.value))
  const issues = computed(() => new Map(qualityRows.value.map(row => [arbitrageRowKey(row), arbitrageIssues(row, settings.value, data.value?.statsHours ?? 0)])))
  const implausible = computed(() => [...issues.value.values()].filter(list => list.length))
  const implausibleReasons = computed(() => countArbitrageIssues(implausible.value))
  const plausibleRows = computed(() => settings.value.plausibleOnly ? qualityRows.value.filter(row => !issues.value.get(arbitrageRowKey(row))?.length) : qualityRows.value)
  const enrichedRows = computed(() => enrichArbitrageRows(plausibleRows.value, settings.value.streakMin))
  const plannedRows = computed(() => planArbitrageRows(enrichedRows.value, settings.value.base, rates.value, settings.value.autoAmount ? null : settings.value.amount))
  const goldRows = computed(() => filterArbitrageGold(
    addArbitrageGold(plannedRows.value, row => tradesGold(row.name, rowTrades(row, row.plan)), row => row.startAmount * (row.resultFactor - 1)),
    settings.value.maxGold
  ))
  const rows = computed(() => sortArbitrageRows(searchArbitrageRows(goldRows.value, settings.value.query), settings.value.sort))
  const notableCount = computed(() => goldRows.value.filter(row => signedStreak(row) >= 3).length)

  const formatTime = (ts: number) => formatShortDateTime(ts, locale.value)
  const windowLabel = computed(() => {
    const value = data.value
    if (!value?.windowStart || value.latestHour === null) return '–'
    return t('arbitrage.windowRange', { from: formatTime(value.windowStart), to: formatTime(value.latestHour + 3_600_000), hours: value.windowHours })
  })
  const latestLabel = computed(() => {
    const hour = data.value?.latestHour
    if (hour === null || hour === undefined) return '–'
    return t('arbitrage.latestRange', { from: formatTime(hour), to: new Date(hour + 3_600_000).toLocaleTimeString(locale.value, { timeStyle: 'short' }) })
  })
  const mainRatesLabel = computed(() => newestMainRates(rates.value) === rates.value.latest ? latestLabel.value : windowLabel.value)

  /** Why there are no loops at all, null while the page works. */
  const statusText = computed(() => {
    if (featuresLoaded.value && !gggExchangeEnabled.value) return t('arbitrage.statusDisabled')
    const status = data.value?.status
    if (status === 'disabled') return t('arbitrage.statusDisabled')
    if (status === 'notRecorded') return t('arbitrage.statusNotRecorded')
    if (status === 'empty') return t('arbitrage.statusEmpty')
    return null
  })

  return {
    league,
    leaguesQuery,
    leagueOptions,
    settings,
    showFilters,
    data,
    loading,
    failed,
    lastRates,
    rows,
    issues,
    implausibleCount: computed(() => implausible.value.length),
    implausibleReasons,
    notableCount,
    windowLabel,
    latestLabel,
    mainRatesLabel,
    statusText
  }
}
