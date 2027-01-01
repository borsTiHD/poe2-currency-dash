import type { ExchangeType } from '~~/shared/types/poe'
import { formatSnapshotIntervalLabel, type ChangeRangeMode } from '~~/shared/types/constants'
import { usesExternalSparkline } from '~/utils/rates'
import { hasWeekCoverage, isRecordedLeague, isRecordedType, recordingStatus, type RecordingStatus } from '~/utils/recording'

/** Snapshot recording scope of this server (`/api/config`); the demo build has history for every pair. */
export function useRecording() {
  const { config } = useAppFeatures()
  const demoBuild = useDemoBuild()
  const { t } = useI18n()
  const info = computed(() => config.value.recording)

  function status(league: string, type: ExchangeType): RecordingStatus {
    if (demoBuild) return 'recorded'
    return recordingStatus(info.value, league, type)
  }

  /** Whether a range of this pair shows the provider's 7 day trend instead of snapshots; the one rule for all views. */
  function isExternalRange(range: ChangeRangeMode, league: string, type: ExchangeType): boolean {
    return usesExternalSparkline(range, type, demoBuild || hasWeekCoverage(info.value, league, type))
  }

  function categoryName(type: ExchangeType): string {
    return t(`categories.${type}`)
  }

  const summary = computed(() => {
    const value = info.value
    const leagues = value.leagues?.length ? value.leagues.join(', ') : t('recording.leagueUnknown')
    return {
      leagues: value.autoLeague ? t('recording.autoLeague', { league: leagues }) : leagues,
      types: value.types.map(categoryName).join(', '),
      interval: formatSnapshotIntervalLabel(value.intervalMinutes)
    }
  })

  return {
    info,
    status,
    isExternalRange,
    isNotRecorded: (league: string, type: ExchangeType) => status(league, type) === 'notRecorded',
    isRecordedLeague: (league: string) => isRecordedLeague(info.value, league),
    isRecordedType: (type: ExchangeType) => isRecordedType(info.value, type),
    categoryName,
    summary
  }
}
