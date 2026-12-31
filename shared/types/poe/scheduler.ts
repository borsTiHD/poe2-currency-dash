import type { ExchangeProviderName, ExchangeType } from './exchange'

export type SchedulerRunStatus = 'success' | 'partial' | 'error' | 'skipped'

export interface SchedulerRunResult {
  league: string
  ok: boolean
  type?: ExchangeType
  profileId?: string
  points?: number
  price?: number
  sampleCount?: number
  totalMatches?: number
  durationMs?: number
  attempts?: number
  retried?: boolean
  queued?: boolean
  nextRetryAt?: number
  error?: string
  fresh?: boolean
}

export interface SchedulerRunDetails {
  durationMs: number
  provider?: ExchangeProviderName
  interval?: string
  leagues?: string[]
  types?: ExchangeType[]
  configPath?: string
  skipped?: string
  error?: string
  rateLimited?: boolean
  retryRun?: boolean
  /** Only the items that were just added or changed. */
  refreshRun?: boolean
  results: SchedulerRunResult[]
}

export interface SchedulerRetryQueueItem {
  task: string
  league: string
  queryKey: string
  attempts: number
  firstFailedAt: number
  lastAttemptAt: number
  nextRetryAt: number
  expiresAt: number
  lastError: string
}

export interface SchedulerTimelineEntry {
  runAt: number
  ok: boolean
  durationMs?: number
  points?: number
  attempts?: number
  retried?: boolean
  queued?: boolean
  error?: string
}

export type SchedulerTimelineBucketStatus = 'success' | 'pending' | 'failed' | 'empty'

export interface SchedulerTimelineBucket {
  start: number
  end: number
  status: SchedulerTimelineBucketStatus
  attempts: SchedulerTimelineEntry[]
}

export interface SchedulerTimelineItem {
  league: string
  queryKey: string
  buckets: SchedulerTimelineBucket[]
}

export interface SchedulerRunDiagnostic extends SchedulerRunDetails {
  task: string
  startedAt: number
  finishedAt: number
  status: SchedulerRunStatus
}

export interface SchedulerDiagnosticsResponse {
  exchange: SchedulerRunDiagnostic | null
  trade: SchedulerRunDiagnostic | null
  retryQueue: {
    exchange: SchedulerRetryQueueItem[]
    trade: SchedulerRetryQueueItem[]
  }
  timeline: {
    exchange: SchedulerTimelineItem[]
    trade: SchedulerTimelineItem[]
  }
}
