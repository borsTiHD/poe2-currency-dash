import type { RangeMode } from '../constants'
import type { ExchangeType } from './exchange'
import type { GggArbitrageCurrency } from './gggArbitrage'
import type { SchedulerRunDiagnostic } from './scheduler'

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
