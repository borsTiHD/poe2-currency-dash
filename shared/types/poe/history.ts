import type { ChangeRangeMode } from '../constants'
import type { CurrencyPoint, ExchangeType } from './exchange'

export interface HistoryApiResponse {
  league: string
  type: ExchangeType
  target: string
  points: Record<string, CurrencyPoint[]>
  volumes: Record<string, CurrencyPoint[]>
  availableFrom?: number
  availableTo?: number
  snapshotCount: number
  /** Stored snapshots of the pair that were calculated from GGG exchange hours (part of `snapshotCount`). */
  calculatedCount?: number
  snapshotIntervalMinutes: number
  resolutionMinutes: number | null
}

export interface MoversSnapshot {
  t: number
  rates: Record<string, number>
}

export interface MoversApiResponse {
  league: string
  type: ExchangeType
  range: ChangeRangeMode
  start: MoversSnapshot | null
  end: MoversSnapshot | null
  /** Ids whose price in that snapshot is not backed by the snapshots around it (brief outliers). */
  unsettled: { start: string[], end: string[] }
}

/** Origin of a stored snapshot: unset = price provider, `ggg` = calculated from recorded GGG Currency Exchange hours. */
export type SnapshotSource = 'ggg'

export interface SnapshotRecord {
  t: number
  league: string
  type: ExchangeType
  rates: Record<string, number>
  volumes?: Record<string, number>
  source?: SnapshotSource
}
