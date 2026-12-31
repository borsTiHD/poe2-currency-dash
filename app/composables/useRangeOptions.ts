import type { ExchangeType } from '~~/shared/types/poe'
import { CHANGE_RANGE_MODES, TRACKED_ITEMS_TYPE, isShortRangeMode, type ChangeRangeMode, type RangeMode } from '~~/shared/types/constants'

interface RangePair<R extends ChangeRangeMode> {
  league: Ref<string>
  type: Ref<ExchangeType>
  range: Ref<R>
}

/** Whether the server records no snapshots of a pair. Then only `7d` has data, so the range switches to it. */
function useNotRecorded<R extends ChangeRangeMode>({ league, type, range }: RangePair<R>, applies: () => boolean, ready: () => boolean) {
  const recording = useRecording()
  const demoBuild = useDemoBuild()
  const notRecorded = computed(() => !demoBuild && applies() && Boolean(league.value) && recording.isNotRecorded(league.value, type.value))

  watchEffect(() => {
    if (ready() && notRecorded.value && type.value !== TRACKED_ITEMS_TYPE) range.value = '7d' as R
  })

  return notRecorded
}

/** Ranges of the pages with a price chart, with the number of stored snapshots. */
export function useChartRangeOptions(pair: RangePair<RangeMode> & {
  /** Named as the source of the external trend. */
  provider: Ref<string>
  snapshotCount: () => number
}) {
  const { t } = useI18n()
  const recording = useRecording()
  const notRecorded = useNotRecorded(pair, () => true, () => true)

  const rangeOptions = computed(() => {
    const count = pair.snapshotCount()
    const disabled = count < 2 || notRecorded.value
    const summary = notRecorded.value
      ? t('common.notRecorded')
      : disabled ? t('common.noSnapshotsYet') : t('common.points', { count })
    const option = (value: RangeMode, label: string) => ({ label, value, disabled })
    return [
      option('24h', t('ranges.24h', { summary })),
      option('3d', t('ranges.3d', { summary })),
      recording.isExternalRange('7d', pair.league.value, pair.type.value)
        ? { label: t('ranges.7d', { provider: pair.provider.value }), value: '7d' as RangeMode, external: true }
        : option('7d', t('ranges.7dSnapshots', { summary })),
      option('30d', t('ranges.30d', { summary })),
      option('90d', t('ranges.90d', { summary })),
      option('all', notRecorded.value ? t('ranges.allNotRecorded') : t('ranges.all', { count }))
    ]
  })

  return { notRecorded, rangeOptions }
}

/** Ranges of the pages that only show the change of one category. */
export function useChangeRangeOptions(pair: RangePair<ChangeRangeMode> & {
  /** False until the stored settings and the URL are applied. */
  ready: Ref<boolean>
  /** False while a page shows all recorded categories at once. */
  singleCategory?: () => boolean
}) {
  const { t } = useI18n()
  const recording = useRecording()
  const { exchangeProvider } = useAppFeatures()
  const applies = pair.singleCategory ?? (() => true)
  const notRecorded = useNotRecorded(pair, applies, () => pair.ready.value)

  const rangeOptions = computed(() => CHANGE_RANGE_MODES.map((value: ChangeRangeMode) => {
    const external = applies() && recording.isExternalRange(value, pair.league.value, pair.type.value)
    const disabled = !external && notRecorded.value
    const range = t(`recommendation.ranges.${value}`)
    const label = external
      ? t('ranges.7d', { provider: exchangeProvider.value })
      : t(disabled ? 'watchlist.rangeNotRecorded' : isShortRangeMode(value) ? 'watchlist.rangeShortSnapshots' : 'watchlist.rangeSnapshots', { range })
    return { label, value, external, disabled }
  }))

  return { notRecorded, rangeOptions }
}
