import { CHANGE_RANGE_MODES, isShortRangeMode, type ChangeRangeMode } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { useLeagues } from '~/composables/usePoeApi'
import { useWatchlistRows } from '~/composables/useWatchlistRows'
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { compareText } from '~/utils/sort'
import { sortWatchlistRows, type WatchlistSort } from '~/utils/watchlist'

export function useWatchlistPage() {
  const { t } = useI18n()
  const { league, range, invertRate, typicalTargetId, settingsLoaded } = useDashboardSettings()
  const { exchangeProvider } = useAppFeatures()
  const watchlist = useWatchlist()
  const leaguesQuery = useLeagues()
  const sort = ref<WatchlistSort>('custom')

  watchEffect(() => {
    if (!settingsLoaded.value) return
    const leagues = leaguesQuery.data.value
    if (!leagues?.length) return
    if (league.value && leagues.some(l => l.name === league.value)) return
    const current = leagues.filter(l => l.isCurrent)
    const preferred = current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0] ?? leagues[0]
    league.value = preferred?.name ?? ''
  })

  const { rows: rawRows, types } = useWatchlistRows({
    entries: watchlist.entries,
    league,
    range,
    targetId: typicalTargetId,
    invert: invertRate
  })
  const rows = computed(() => sortWatchlistRows(rawRows.value, sort.value))

  const demoBuild = useDemoBuild()
  const recording = useRecording()
  const notRecordedTypes = computed(() => demoBuild || !league.value
    ? []
    : types.value.filter(type => !recording.isExternalRange(range.value, league.value, type) && recording.isNotRecorded(league.value, type)))
  const notRecordedNote = computed(() => notRecordedTypes.value.length
    ? t('watchlist.notRecorded', { categories: notRecordedTypes.value.map(recording.categoryName).join(', '), league: league.value })
    : '')

  const externalTypes = computed(() => league.value ? types.value.filter(type => recording.isExternalRange('7d', league.value, type)) : [])
  /** Some categories fall back to the provider trend while others show own snapshots. */
  const mixedTypes = computed(() => externalTypes.value.length > 0 && externalTypes.value.length < types.value.length)
  const mixedSourceNote = computed(() => range.value === '7d' && mixedTypes.value
    ? t('watchlist.mixedSources', { categories: externalTypes.value.map(recording.categoryName).join(', '), provider: exchangeProvider.value })
    : '')

  const targetName = computed(() => TYPICAL_CURRENCY_META[typicalTargetId.value].name)
  const targetImage = computed(() => TYPICAL_CURRENCY_META[typicalTargetId.value].image)
  const targetOptions = computed(() => TYPICAL_CURRENCY_IDS.map(id => ({
    label: TYPICAL_CURRENCY_META[id].name,
    value: id as TypicalCurrencyId,
    avatar: { src: TYPICAL_CURRENCY_META[id].image, alt: TYPICAL_CURRENCY_META[id].name }
  })))

  const leagueOptions = computed(() =>
    (leaguesQuery.data.value ?? [])
      .map(l => ({
        label: l.isCurrent ? t('common.currentLeague', { name: l.name }) : l.name,
        value: l.name
      }))
      .sort((a, b) => compareText(a.value, b.value))
  )

  const rangeOptions = computed(() => CHANGE_RANGE_MODES.map((value: ChangeRangeMode) => ({
    label: value === '7d' && externalTypes.value.length
      ? t(mixedTypes.value ? 'watchlist.range7dMixed' : 'ranges.7d', { provider: exchangeProvider.value })
      : t(isShortRangeMode(value) ? 'watchlist.rangeShortSnapshots' : 'watchlist.rangeSnapshots', { range: t(`recommendation.ranges.${value}`) }),
    value,
    external: value === '7d' && externalTypes.value.length > 0
  })))

  const sortOptions = computed(() => [
    { label: t('watchlist.sortCustom'), value: 'custom' as WatchlistSort },
    { label: t('watchlist.sortChange'), value: 'change' as WatchlistSort },
    { label: t('watchlist.sortName'), value: 'name' as WatchlistSort }
  ])

  return {
    league,
    range,
    invertRate,
    typicalTargetId,
    sort,
    rows,
    types,
    notRecordedNote,
    mixedSourceNote,
    targetName,
    targetImage,
    targetOptions,
    leagueOptions,
    rangeOptions,
    sortOptions,
    leaguesQuery,
    watchlist
  }
}
