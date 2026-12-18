import type { RangeMode } from '~/composables/useDashboardSettings'
import { rangeToMs } from '~/utils/rates'
import { DEFAULT_SNAPSHOT_INTERVAL_MINUTES } from '~~/shared/types/constants'

export type HistorySourceKind = 'external' | 'tracked' | 'snapshots' | 'demo'

export interface HistorySourceInput {
  range: RangeMode
  demo: boolean
  tracked?: boolean
  snapshotCount: number
  availableFrom?: number
  intervalMinutes?: number
  now?: number
}

export interface HistorySourceInfo {
  kind: HistorySourceKind
  hasSnapshots: boolean
  coverageFrom?: number
  partialCoverage: boolean
}

export function isExternalRange(range: RangeMode, tracked = false): boolean {
  return range === '7d' && !tracked
}

export function describeHistorySource(input: HistorySourceInput): HistorySourceInfo {
  const hasSnapshots = input.snapshotCount >= 2
  const coverageFrom = hasSnapshots && Number.isFinite(input.availableFrom) ? input.availableFrom : undefined
  if (input.range === '7d') {
    return { kind: input.tracked ? 'tracked' : 'external', hasSnapshots, coverageFrom, partialCoverage: false }
  }
  const rangeMs = rangeToMs(input.range)
  const now = input.now ?? Date.now()
  const toleranceMs = (input.intervalMinutes ?? DEFAULT_SNAPSHOT_INTERVAL_MINUTES) * 60_000
  const partialCoverage = rangeMs !== null
    && coverageFrom !== undefined
    && coverageFrom - toleranceMs > now - rangeMs
  return {
    kind: input.demo ? 'demo' : 'snapshots',
    hasSnapshots,
    coverageFrom,
    partialCoverage
  }
}
