import type { ExchangeType, SnapshotRecordingInfo } from '~~/shared/types/poe'

export type RecordingStatus = 'recorded' | 'notRecorded' | 'unknown'

/** Whether the server records snapshot history for a league/category pair; `unknown` before the config is loaded or while the recorded league cannot be resolved (never treated as not recorded). */
export function recordingStatus(info: SnapshotRecordingInfo | undefined, league: string, type: ExchangeType): RecordingStatus {
  if (!info || info.leagues === null) return 'unknown'
  if (!info.types.includes(type)) return 'notRecorded'
  return info.leagues.includes(league) ? 'recorded' : 'notRecorded'
}

/** Whether own snapshots cover the last 7 days of a pair, so `7d` does not need the provider trend. */
export function hasWeekCoverage(info: SnapshotRecordingInfo | undefined, league: string, type: ExchangeType): boolean {
  return Boolean(info?.weekCovered[league]?.includes(type))
}

export function isRecordedLeague(info: SnapshotRecordingInfo | undefined, league: string): boolean {
  return Boolean(info?.leagues?.includes(league))
}

export function isRecordedType(info: SnapshotRecordingInfo | undefined, type: ExchangeType): boolean {
  return Boolean(info?.types.includes(type))
}
