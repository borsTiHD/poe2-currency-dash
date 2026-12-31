import type { AlertChannelType, AlertRuleEntry, AlertRuleErrors, AlertRuleState } from './alerts'
import type { TrackedItemErrors, TrackedItemProfile } from './trackedItems'

/** `readOnly` = the server may not change the file, `invalid` = no usable JSON, `unreadable` = missing or no access. */
export type AdminConfigFileStatus = 'ok' | 'readOnly' | 'invalid' | 'unreadable'

/** Why a change in the admin area was refused; sent as `data.code` of the error response. */
export type AdminErrorCode = 'conflict' | 'readOnly' | 'invalid' | 'unreadable' | 'writeFailed' | 'validation'

export interface AdminErrorData {
  code: AdminErrorCode
  /** Only with `validation`. */
  errors?: TrackedItemErrors | AlertRuleErrors
}

/** Entry of a config file that can only be repaired in the file itself; `position` counts from 1. */
export interface AdminFileOnlyEntry {
  position: number
  id: string | null
  label: string | null
  reason: 'invalid' | 'duplicate'
}

export interface AdminTrackedItemsResponse {
  /** Hash of the file content; a change is refused when the file has another one by then. */
  version: string
  status: AdminConfigFileStatus
  configPath: string
  tradeEnabled: boolean
  /** Editable entries in file order, disabled ones included. */
  items: TrackedItemProfile[]
  fileOnly: AdminFileOnlyEntry[]
  /** Ids with stored prices, including ids of deleted items. */
  idsWithHistory: string[]
  /** Max active items (`POE2_TRADE_MAX_TRACKED_ITEMS`), only checked when an item becomes active here. */
  maxActive: number
  intervalMinutes: number
  nextRunAt: number | null
  /** Ids whose price is being fetched right now, because they were just added or changed. */
  refreshing: string[]
  /** Items whose last price request failed and will be repeated. */
  retries: AdminTrackedItemRetry[]
}

/** `invalid` = unknown type or no http(s) address; addresses and tokens never leave the server. */
export interface AdminAlertChannel {
  id: string
  type: AlertChannelType | null
  status: 'active' | 'off' | 'invalid'
}

/** Result of a test message; `code` is the error code of the connection, e.g. `ENOTFOUND`. */
export type AlertChannelTestResponse
  = | { ok: true }
    | { ok: false, reason: 'timeout' }
    | { ok: false, reason: 'http', status: number }
    | { ok: false, reason: 'network', code: string | null }

export interface AdminAlertRule extends AlertRuleEntry {
  item: { name: string, image?: string }
  target: { name: string, image?: string }
  states: AlertRuleState[]
}

export interface AdminAlertRulesResponse {
  /** Hash of the file content; a change is refused when the file has another one by then. */
  version: string
  status: AdminConfigFileStatus
  configPath: string
  /** `POE2_ALERTS_ENABLED` */
  enabled: boolean
  channels: AdminAlertChannel[]
  /** Editable entries in file order, disabled ones included. */
  rules: AdminAlertRule[]
  fileOnly: AdminFileOnlyEntry[]
  /** Max enabled rules (`POE2_ALERTS_MAX_RULES`). */
  maxRules: number
}

export interface AdminTrackedItemRetry {
  id: string
  league: string
  /** `NO_TRADE_LISTINGS_ERROR` or a message of the trade API. */
  error: string
  nextRetryAt: number
}

export interface AdminTrackedItemRequest {
  version: string
  /** The complete item; on changes the id of the URL counts. */
  item?: Omit<TrackedItemProfile, 'id'> & { id?: string }
  /** Only for changes: switches the item on or off and leaves everything else alone. */
  enabled?: boolean
}
