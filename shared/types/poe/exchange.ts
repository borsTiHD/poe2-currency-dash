import type { PriceConversion, PriceOrigin } from '../../utils/priceOrigin'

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
