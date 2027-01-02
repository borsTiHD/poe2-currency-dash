import type { TradePriceMethod } from '../constants'
import type { AlertsInfo } from './alerts'
import type { ExchangeProviderName, ExchangeType } from './exchange'
import type { GggExchangeStatus } from './gggExchange'
import type { SchedulerDiagnosticsResponse } from './scheduler'
import type { TrackedItemProfile } from './trackedItems'

export type DatabaseDialectName = 'sqlite' | 'postgres'

export interface SnapshotRecordingInfo {
  leagues: string[] | null
  types: ExchangeType[]
  /** Categories per league whose own snapshots cover the last 7 days (used instead of the provider trend). */
  weekCovered: Record<string, ExchangeType[]>
  autoLeague: boolean
  intervalMinutes: number
}

export interface SnapshotBudget {
  leagueCount: number
  leaguesAutomatic: boolean
  /** Categories requested from the provider in every run. */
  typeCount: number
  /** Categories priced from the GGG exchange hours, which need a provider request only for names and icons. */
  gggTypeCount: number
  requestsPerRun: number
  requestsPerHour: number
  minIntervalMs: number
  estimatedRunMs: number
  intervalMs: number
  status: 'ok' | 'tight' | 'exceeds'
  interactive: {
    requestLimit: number
    windowMinutes: number
    maxWaitSeconds: number
  }
}

export interface DatabaseSizeInfo {
  totalBytes: number
  walBytes: number | null
  freeBytes: number | null
  tables: Array<{ name: string, bytes: number }>
  snapshotCount: number
  projectedBytes: number | null
  retentionDays: number
}

export interface ServerInfoResponse {
  version: string
  provider: ExchangeProviderName
  /** Whether POE2_CONTACT is usable; the value itself is never exposed. */
  contact: 'set' | 'missing' | 'invalid'
  database: DatabaseDialectName | null
  databaseSize: DatabaseSizeInfo | null
  tradeEnabled: boolean
  snapshots: {
    intervalMinutes: number
    retentionDays: number
    leagues: string[]
    types: ExchangeType[]
    typesConfig: string[]
    budget: SnapshotBudget
  }
  trackedItems: {
    intervalMinutes: number
    configPath: string
    items: TrackedItemProfile[]
  }
  diagnostics: SchedulerDiagnosticsResponse
  alerts: AlertsInfo
  gggExchange: GggExchangeStatus | null
  nextRuns: {
    exchange: number | null
    trade: number | null
  }
  serverTime: number
}

export interface AppRelease {
  version: string
  /** Page of the release on GitHub. */
  url: string
  publishedAt: number | null
}

/** `off` = switched off (`POE2_UPDATE_CHECK_ENABLED`), `unknown` = GitHub has not answered yet. */
export type UpdateState = 'current' | 'outdated' | 'unknown' | 'off'

export interface UpdateStatusResponse {
  state: UpdateState
  latest: AppRelease | null
  /** Last answer of GitHub; stays while later checks fail. */
  checkedAt: number | null
}

export type ServerInfoAccess = 'public' | 'admin'

export interface AppConfigResponse {
  exchangeProvider: ExchangeProviderName
  tradeEnabled: boolean
  tradeIntervalMinutes: number
  tradePriceMethod: TradePriceMethod
  tradePriceSampleSize: number
  tradeMinListingAgeSeconds: number
  serverInfoEnabled: boolean
  /** Who may open the server info (`POE2_SERVER_INFO_ACCESS`). */
  serverInfoAccess: ServerInfoAccess
  /** GGG Currency Exchange recording is on (`POE2_GGG_EXCHANGE_ENABLED`). */
  gggExchangeEnabled: boolean
  /** Prices of the recorded exchange categories are calculated from the GGG exchange hours. */
  gggPrices: boolean
  exchangeCacheMinutes: number
  recording: SnapshotRecordingInfo
}
