import type { PriceConversion, PriceOrigin } from '../utils/priceOrigin'
import type { ChangeRangeMode, RangeMode, TradePriceMethod } from './constants'

export type ExchangeProviderName = 'poe.ninja' | 'poe2scout'

export interface PoeLeague {
  id: string
  name: string
  url?: string
  realm?: string
  isCurrent?: boolean
}

export type ExchangeType
  = | 'Currency'
    | 'Fragments'
    | 'Abyss'
    | 'UncutGems'
    | 'LineageSupportGems'
    | 'Essences'
    | 'SoulCores'
    | 'Idols'
    | 'Runes'
    | 'Ritual'
    | 'Expedition'
    | 'Delirium'
    | 'Breach'
    | 'Verisium'
    | 'Forgemarks'
    | 'UniqueWeapons'
    | 'UniqueArmours'
    | 'UniqueAccessories'
    | 'UniqueFlasks'
    | 'UniqueCharms'
    | 'UniqueJewels'
    | 'UniqueSanctumRelics'
    | 'UniqueTablets'
    | 'PrecursorTablets'
    | 'TrackedItems'

export interface ExchangeCore {
  items: ExchangeItem[]
  rates: Record<string, number>
  primary: string
  secondary?: string
}

export interface ExchangeItem {
  id: string
  name: string
  image?: string
  category?: string
  detailsId?: string
}

export interface Sparkline {
  totalChange: number
  data: Array<number | null>
}

export interface ExchangeLine extends PriceOrigin {
  id: string
  primaryValue: number
  volumePrimaryValue?: number
  maxVolumeCurrency?: string
  maxVolumeRate?: number
  sparkline?: Sparkline
  secondaryValue?: number
  name?: string
  image?: string
  category?: string
  detailsId?: string
  baseType?: string
  variant?: string
  listingCount?: number
  corrupted?: boolean
  levelRequired?: number
  tradeUrl?: string
}

export interface ExchangeOverviewResponse {
  core: ExchangeCore
  lines: ExchangeLine[]
  items: ExchangeItem[]
  sparklineWindowHours?: number
}

export interface CurrencyPoint {
  t: number
  // Close value for OHLC points; the sole value for raw snapshot points.
  v: number
  // Present when history was aggregated into time buckets (server-side OHLC).
  o?: number
  h?: number
  l?: number
  // Number of snapshots in an aggregated bucket when more than one.
  n?: number
  // Number of snapshots in the point that were calculated from GGG exchange hours (missing = none).
  g?: number
}

export interface CurrencySeries {
  id: string
  name: string
  image?: string
  category?: string
  type: ExchangeType
  primaryValue: number
  volumePrimaryValue?: number
  baseType?: string
  listingCount?: number
  corrupted?: boolean
  levelRequired?: number
  variant?: string
  tradeUrl?: string
  /** Set when the price is converted instead of coming from trades against the target. */
  conversion?: PriceConversion
  sparklineTotalChange?: number
  /** Change and mini sparkline come from the provider trend (`sparkline`) instead of `history`. */
  external?: boolean
  // sparkline values already converted to target currency
  sparkline: Array<number | null>
  // optional historical points from snapshots (unix ms, value in target)
  history: CurrencyPoint[]
  // historical traded volume snapshots in the provider's primary currency
  volumeHistory: CurrencyPoint[]
}

export interface ExchangeApiResponse {
  league: string
  type: ExchangeType
  fetchedAt: number
  source: 'cache' | 'live'
  stale?: boolean
  provider: ExchangeProviderName
  /** Prices calculated from the GGG Currency Exchange; `provider` then only supplied names and icons. */
  priceSource?: 'ggg'
  /** End of the newest exchange hour in the prices (epoch ms), only with `priceSource`. */
  pricesUntil?: number
  sparklineWindowHours?: number
  core: ExchangeCore
  lines: ExchangeLine[]
  items: ExchangeItem[]
}

export type TradeItemRarity = 'normal' | 'magic' | 'rare' | 'unique' | 'any'

export interface TrackedItemProfile {
  id: string
  label?: string
  baseType?: string
  name?: string
  rarity?: TradeItemRarity
  minItemLevel?: number
  maxItemLevel?: number
  minQuality?: number
  corrupted?: boolean
  instantBuyout?: boolean
  onlineOnly?: boolean
  enabled?: boolean
}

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

export type GggExchangePairsMode = 'reference' | 'traded' | 'all'

export type GggExchangeLeagueState = 'missing' | 'loading' | 'complete'

export interface GggExchangeLeagueStatus {
  league: string
  /** `missing` = nothing stored yet, `loading` = published hours are still missing (backfill or catch-up), `complete` = up to date. */
  state: GggExchangeLeagueState
  /** Hours from the first stored hour up to the newest published hour (target of the backfill). */
  expectedHours: number | null
  /** Rough time until the league is up to date, from the last run's speed. */
  estimatedRemainingMs: number | null
  /** Size of the stored pair data (JSON payload, without database overhead). */
  bytes: number
  /** `bytes` extrapolated to the retention window (average per stored hour). */
  projectedBytes: number | null
  /** Stored exchange hours (epoch ms of the hour start). */
  hours: number
  firstHour: number | null
  lastHour: number | null
  /** Pairs stored for the newest hour. */
  lastPairCount: number | null
  /** Hours between the newest stored hour and the newest published hour (0 = up to date). */
  behindHours: number | null
}

export interface GggExchangeRunProgress {
  startedAt: number
  /** `searching` = locating the league start (binary search), `loading` = storing hours. */
  phase: 'searching' | 'loading'
  /** Hour being loaded (epoch ms). */
  currentHour: number | null
  fetchedHours: number
  plannedHours: number
}

/** Items traded in the last stored hours of a league and whether they have a price line. */
export interface GggItemCoverage {
  league: string
  latestHour: number
  hours: number
  traded: number
  matched: number
  /** Metadata ids missing in `gggItems.json` (refreshed by `pnpm ggg:item-map`); the list is capped. */
  unknownCount: number
  unknown: string[]
  /** Known item names without a line in the recorded categories; the list is capped. */
  withoutLineCount: number
  withoutLine: string[]
}

/** `provider` = only verified for poe.ninja prices, so it does not run with another price provider. */
export type GggGapFillState = 'active' | 'off' | 'provider'
/** `waiting` = switched on, but the newest exchange hours are not loaded yet, so the provider prices are used. */
export type GggPricesState = 'active' | 'waiting' | 'off' | 'provider'

export interface GggExchangeStatus {
  enabled: boolean
  /** Progress of the run in this server process right now, null when idle. */
  running: GggExchangeRunProgress | null
  /** Next planned run in this server process (epoch ms), null when unknown. */
  nextRunAt: number | null
  retentionDays: number
  /** Sum of `bytes` over all leagues. */
  totalBytes: number
  pairsMode: GggExchangePairsMode
  backfill: boolean
  /** Missing snapshots are calculated from the stored exchange hours (`POE2_GGG_EXCHANGE_FILL_SNAPSHOTS`). */
  gapFill: { state: GggGapFillState, snapshots: number }
  /** Exchange categories whose current prices are calculated from the exchange hours. */
  prices: { state: GggPricesState, categories: number }
  /** Newest published (completed) exchange hour, epoch ms. */
  latestPublishedHour: number
  items: number
  leagues: GggExchangeLeagueStatus[]
  /** Item mapping per league with stored hours. */
  coverage: GggItemCoverage[]
  lastRun: SchedulerRunDiagnostic | null
}

export interface ServerInfoResponse {
  version: string
  provider: ExchangeProviderName
  /** Whether POE2_CONTACT is usable; the value itself is never exposed. */
  contact: 'set' | 'missing' | 'invalid'
  database: DatabaseDialectName | null
  databaseSize: DatabaseSizeInfo | null
  demoEnabled: boolean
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

export type AlertPriceCondition = 'above' | 'below' | 'changePercent'
/** Conditions on GGG Currency Exchange data, checked after every stored exchange hour. */
export type AlertGggCondition = 'gggVolumeChange' | 'gggStockBelow' | 'gggSwingAbove'
export type AlertCondition = AlertPriceCondition | AlertGggCondition
export type AlertChannelType = 'discord' | 'ntfy' | 'generic'

export interface AlertRule {
  id: string
  label?: string
  league?: string
  type: ExchangeType
  itemId: string
  targetId: string
  condition: AlertCondition
  value: number
  windowHours?: number
  cooldownMinutes: number
  channels: string[]
}

export interface AlertRuleState {
  league: string
  active: boolean
  lastValue: number | null
  lastCheckedAt: number
  lastTriggeredAt: number | null
  lastDeliveredAt: number | null
  lastError: string | null
}

/** Rule as written in `alerts.json`: disabled ones included, `channels` may name channels that are off or missing. */
export interface AlertRuleEntry extends AlertRule {
  enabled: boolean
}

export type AlertRuleField = keyof AlertRuleEntry
export type AlertRuleErrorCode = 'required' | 'invalid' | 'tooLong' | 'range' | 'positive' | 'changeRange' | 'sameItem' | 'notOnExchange' | 'unknownChannel' | 'idFormat' | 'taken' | 'limit'
export type AlertRuleErrors = Partial<Record<AlertRuleField, AlertRuleErrorCode>>

export interface AlertsInfo {
  enabled: boolean
  configPath: string
  channels: Array<{ id: string, type: AlertChannelType }>
  rules: Array<AlertRule & { states: AlertRuleState[] }>
}

export interface TrackedItemsResponse {
  items: TrackedItemProfile[]
  /** Ids whose price is being fetched right now, because they were just added or changed. */
  refreshing: string[]
  /** Next regular price run, null while trade is off. */
  nextRunAt: number | null
}

export type TrackedItemField = keyof TrackedItemProfile
export type TrackedItemErrorCode = 'required' | 'invalid' | 'tooLong' | 'range' | 'belowMin' | 'idFormat' | 'reserved' | 'taken' | 'limit'
export type TrackedItemErrors = Partial<Record<TrackedItemField, TrackedItemErrorCode>>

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

export type ServerInfoAccess = 'public' | 'admin'

/** Of someone who is signed in; visitors have none. */
export type AuthRole = 'user' | 'admin'

/** How to sign in to this server; there is only one way at a time. */
export type LoginMethod = 'oidc' | 'password'

/** `method` is null while no login is configured; `role` and `name` only for someone who is signed in. */
export interface AuthSessionResponse {
  method: LoginMethod | null
  role: AuthRole | null
  name: string | null
}

/** Body of a refused password login. */
export interface PasswordErrorData {
  code: 'wrong' | 'tooMany' | 'insecure'
}

/** Why a login ended on the login page without a session. */
export type LoginFailureReason = 'expired' | 'denied' | 'unavailable' | 'failed' | 'noGroups' | 'noAccess' | 'forbidden'

export interface AppConfigResponse {
  exchangeProvider: ExchangeProviderName
  demoEnabled: boolean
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

/** `notRecorded` = the league is not recorded, `unmapped` = no GGG exchange item for this id, `empty` = no trades in the range. */
export type GggItemExchangeStatus = 'ok' | 'disabled' | 'notRecorded' | 'unmapped' | 'empty'

export interface GggItemExchangePartner {
  metadataId: string
  name: string
  /** Provider line of the partner when it could be matched by name. */
  id?: string
  type?: ExchangeType
  image?: string
  /** Units of the page item traded against this partner. */
  volumeSelf: number
  /** Units of the partner traded against the page item. */
  volumePartner: number
  /** Volume weighted partner units per 1 page item (`volumePartner / volumeSelf`). */
  rate: number
  /** Lowest / highest hourly volume weighted rate in the range, partner units per 1 page item. */
  low: number | null
  high: number | null
  /** Hours with trades in this pair. */
  hours: number
  /** Volume weighted rate of the last 24 stored hours, null without trades there. */
  recentRate: number | null
}

export type GggArbitrageCurrency = 'exalted' | 'divine' | 'chaos'
export type GggArbitrageWindow = 1 | 3 | 6 | 12 | 24

/** Activity of one way: an item (or main currency) traded against a main currency. */
export interface GggArbitrageLeg {
  /** Units of the item traded in the window. */
  units: number
  /** Hours with trades within the last `statsHours` stored hours. */
  hours: number
  /** Lowest/highest units of the item on offer in the newest hour of the window, null without data. */
  itemStock: [number, number] | null
  /** Lowest/highest units of the main currency on offer (buyers of the item) in the newest hour of the window. */
  currencyStock: [number, number] | null
  /** Newest hourly rate against the median of the last `statsHours` hours in percent, null with too few hours. */
  rateChange: number | null
}

export interface GggArbitrageRow {
  metadataId: string
  name: string
  id?: string
  type?: ExchangeType
  image?: string
  /** Detour currency: item -> detour currency -> base currency. */
  via: GggArbitrageCurrency
  /** Base currency per 1 item, traded directly (volume weighted). */
  direct: number
  /** Base currency per 1 item over the detour (item -> detour volume weighted, converted with detour -> base of the window). */
  indirect: number
  /** `direct / indirect - 1` in percent. */
  deviation: number
  /** Deviation of the same item and detour in the previous windows, newest first (percent, null = no trades). */
  history: Array<number | null>
  volumeDirect: number
  volumeLeg: number
  /** `direct` and `indirect` of the newest stored hour alone, null when one of the two ways had no trades in it. */
  latest: { direct: number, indirect: number } | null
  /** Activity of the item against the base (`direct`) and against the detour currency (`detour`). */
  legs: { direct: GggArbitrageLeg, detour: GggArbitrageLeg }
  /** Highest / lowest order ratio within the window, per leg (1 = all trades at one ratio). */
  spanDirect: number | null
  spanLeg: number | null
}

/** Volume weighted rates between the three main currencies in the window. */
export interface GggArbitrageReferenceRates {
  exaltedPerDivine: number | null
  chaosPerDivine: number | null
  exaltedPerChaos: number | null
}

export interface GggArbitrageResponse {
  league: string
  status: 'ok' | 'disabled' | 'notRecorded' | 'empty'
  base: GggArbitrageCurrency
  windowHours: GggArbitrageWindow
  latestHour: number | null
  windowStart: number | null
  /** Windows with data (newest included), the length of every row's `history`. */
  windows: number
  reference: GggArbitrageReferenceRates | null
  /** Main currency rates of the newest stored hour alone. */
  latestReference: GggArbitrageReferenceRates | null
  /** Activity of each detour currency against the base currency. */
  mainLegs: Partial<Record<GggArbitrageCurrency, GggArbitrageLeg>>
  /** Stored hours behind `hours` and `rateChange` of the legs (up to 24, fewer right after a league start). */
  statsHours: number
  rows: GggArbitrageRow[]
}

/** Supply and rate swing of one item over the last stored hours, from its pairs with Divine/Exalted/Chaos. */
export interface GggItemStats {
  /** Typical units on offer: median of the hourly lowest order book stock, null without data. */
  stock: number | null
  /** Hours with trades against a main currency. */
  tradedHours: number
  /** Typical distance (percent) of the hourly average rate from its median, null with too few hours. */
  swing: number | null
}

/** How well a price held up over the window, all values as positive or signed percent. */
export interface GggStabilityMetrics {
  /** Largest fall from a previous high (0-100). */
  drawdown: number
  /** How far the last price is below the highest one that held for 8 hours (0-100). */
  belowHigh: number
  /** Largest fall within 24 hours (0-100). */
  worstDay: number
  /** Signed change from the first to the last price of the window. */
  change: number
}

export interface GggStabilityRow extends GggStabilityMetrics {
  name: string
  /** Provider line of the item, missing when no recorded category carries it. */
  id?: string
  type?: ExchangeType
  image?: string
  /** Current price in Divine Orbs. */
  price: number
  /** Average traded value per day against the main currencies, in Divine Orbs. */
  turnover: number
  /** Typical units on offer over the last 24 stored hours, null without data. */
  stock: number | null
  /** Prices in Divine Orbs per bucket, oldest first; null without trades. */
  prices: Array<number | null>
}

/** Main currency for comparison, measured in `against` (Divine itself is measured in Chaos). */
export interface GggStabilityReference extends GggStabilityMetrics {
  id: GggArbitrageCurrency
  against: GggArbitrageCurrency
  /** Current price in `against`. */
  price: number
}

/** Items that kept their value best in Divine Orbs over the recorded GGG exchange hours. */
export interface GggStabilityResponse {
  league: string
  status: 'ok' | 'disabled' | 'notRecorded' | 'empty' | 'tooShort'
  /** Newest stored exchange hour (epoch ms). */
  latestHour: number | null
  /** Stored hours behind the ranking and the minimum needed for one. */
  coveredHours: number
  minHours: number
  /** Items that passed the trading and turnover filters. */
  ranked: number
  rows: GggStabilityRow[]
  references: GggStabilityReference[]
}

/** How far the regularly traded items are below their high of the last days, in Divine Orbs (portfolio warning). */
export interface GggDropsResponse {
  league: string
  status: GggStabilityResponse['status']
  /** Newest stored exchange hour (epoch ms). */
  latestHour: number | null
  /** Percent below the high (0-100), keyed `type:id`; items without enough trades are missing. */
  drops: Record<string, number>
}

/** GGG exchange volume of every matched line of a league over the last stored hours. */
export interface GggVolumesResponse {
  league: string
  status: 'ok' | 'disabled' | 'notRecorded' | 'empty'
  /** Newest stored exchange hour (epoch ms). */
  latestHour: number | null
  /** Window of `units` in hours (ending with `latestHour`). */
  hours: number
  /** Stored hours inside the window (fewer right after a league start). */
  coveredHours: number
  /** Traded units per line, keyed `type:id`. */
  units: Record<string, number>
  /** Supply and rate swing per line, keyed `type:id`. */
  stats: Record<string, GggItemStats>
}

export interface GggItemExchangeResponse {
  league: string
  type: ExchangeType
  id: string
  range: RangeMode
  status: GggItemExchangeStatus
  metadataId: string | null
  /** Bucket size of `volume`: hourly up to 7 days, UTC days beyond. */
  resolution: 'hour' | 'day'
  /** Newest stored exchange hour of the league (epoch ms). */
  latestHour: number | null
  /** Traded units of the page item per bucket (bucket start, epoch ms). */
  volume: Array<{ t: number, v: number }>
  totalVolume: number
  partners: GggItemExchangePartner[]
  /** Supply and rate swing of the last 24 stored hours, independent of `range`. */
  recent: (GggItemStats & { coveredHours: number }) | null
}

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

/** `ok` = tracked with a fresh snapshot, `stale` = tracked but the latest snapshot is too old. */
export type MarketCategoryStatus = 'ok' | 'stale' | 'empty' | 'untracked'

export interface MarketCategoryInfo {
  type: ExchangeType
  tracked: boolean
  status: MarketCategoryStatus
  latestAt: number | null
  startAt: number | null
  itemCount: number
}

/** Typical currency primary values (divine/exalted/chaos) of a category's start/end snapshot. */
export interface MarketReference {
  start: Record<string, number> | null
  end: Record<string, number>
}

/** Item of any category for searches that do not ask for the category first. */
export interface ItemListEntry {
  type: ExchangeType
  id: string
  name: string
  image?: string
  /** Only when it differs from the name. */
  baseType?: string
}

/** Every known item of a league, from the stored item catalog (recorded categories only). */
export interface ItemListResponse {
  league: string
  items: ItemListEntry[]
}

export interface MarketApiItem extends PriceOrigin {
  type: ExchangeType
  id: string
  name: string
  image?: string
  category?: string
  baseType?: string
  value: number
  startValue?: number
  volume?: number
  listingCount?: number
  /** Start or latest price is not backed by the snapshots around it (brief outlier). */
  unsettled?: true
}

export interface MarketApiResponse {
  league: string
  range: ChangeRangeMode
  generatedAt: number
  intervalMinutes: number
  categories: MarketCategoryInfo[]
  references: Partial<Record<ExchangeType, MarketReference>>
  items: MarketApiItem[]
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

export interface RateLimitActivityBucket {
  t: number
  scheduler: number
  interactive: number
  trade: number
  /** Requests to the GGG Currency Exchange CDN (scheduler only). */
  ggg: number
  rejected: number
  rateLimited: number
}

/** `provider` = exchange price provider (poe.ninja / poe2scout), `gggExchange` = scheduler-only GGG Currency Exchange CDN. */
export type UpstreamHostRole = 'provider' | 'gggExchange'

export type UpstreamHostStatus = 'free' | 'busy' | 'blocked'

export interface UpstreamHostRateLimit {
  host: string
  role: UpstreamHostRole
  status: UpstreamHostStatus
  minIntervalMs: number
  lastRequestAt: number | null
  cooldownUntil: number | null
  lastRateLimitedAt: number | null
  queued: { scheduler: number, interactive: number }
  interactive: {
    used: number
    limit: number
    windowMs: number
    maxWaitMs: number
    nextSlotAt: number | null
  }
  totals: {
    requests: number
    rateLimited: number
    rejected: number
    averageWaitMs: number | null
  }
}

export interface TradeRateLimitRule {
  kind: 'search' | 'fetch'
  maxHits: number
  periodMs: number
  used: number
  fromServer: boolean
}

export interface RateLimitStatusResponse {
  generatedAt: number
  startedAt: number
  upstream: {
    interactiveLimit: number
    interactiveWindowMs: number
    hosts: UpstreamHostRateLimit[]
  }
  trade: {
    enabled: boolean
    cooldownUntil: number | null
    lastRequestAt: number | null
    spacingMs: number
    rules: TradeRateLimitRule[]
    totals: { requests: number, rateLimited: number }
  }
  caches: {
    history: { hits: number, misses: number, entries: number, points: number }
    exchange: { requests: number, upstreamFetches: number }
  }
  activity: {
    bucketMs: number
    buckets: RateLimitActivityBucket[]
  }
}
