import type { ExchangeProviderName, ExchangeType } from './poe'

export const MARKET_EXCHANGE_TYPES: ExchangeType[] = [
  'Currency',
  'Fragments',
  'Abyss',
  'UncutGems',
  'LineageSupportGems',
  'Essences',
  'SoulCores',
  'Idols',
  'Runes',
  'Ritual',
  'Expedition',
  'Delirium',
  'Breach',
  'Verisium',
  'Forgemarks'
]

export const TRACKED_ITEMS_TYPE: ExchangeType = 'TrackedItems'

export const UNIQUE_ITEM_TYPES: ExchangeType[] = [
  'UniqueWeapons',
  'UniqueArmours',
  'UniqueAccessories',
  'UniqueFlasks',
  'UniqueCharms',
  'UniqueJewels',
  'UniqueSanctumRelics',
  'UniqueTablets',
  'PrecursorTablets'
]

export const EXCHANGE_TYPES: ExchangeType[] = [...MARKET_EXCHANGE_TYPES, TRACKED_ITEMS_TYPE, ...UNIQUE_ITEM_TYPES]
export const UNIQUE_ITEM_TYPE_SET = new Set<string>(UNIQUE_ITEM_TYPES)

export function isUniqueItemType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && UNIQUE_ITEM_TYPE_SET.has(value)
}

export const EXCHANGE_PROVIDERS: ExchangeProviderName[] = ['poe.ninja', 'poe2scout']
export const DEFAULT_EXCHANGE_PROVIDER: ExchangeProviderName = 'poe.ninja'
export const EXCHANGE_PROVIDER_URLS: Record<ExchangeProviderName, string> = {
  'poe.ninja': 'https://poe.ninja/poe2/economy',
  'poe2scout': 'https://poe2scout.com'
}
export const TRACKED_ITEMS_SOURCE_NAME = 'GGG Trade'
export const DEFAULT_TRADE_ITEM_INTERVAL_MINUTES = 120
export const DEFAULT_EXCHANGE_CACHE_MINUTES = 10
export const TRACKED_ITEMS_SOURCE_URL = 'https://www.pathofexile.com/trade2'

/** Stored as the error of a price request without any usable offer, so the UI can translate it. */
export const NO_TRADE_LISTINGS_ERROR = 'No matching listings found'
export const GGG_EXCHANGE_SOURCE_NAME = 'GGG Currency Exchange'
export const GGG_EXCHANGE_SOURCE_URL = 'https://www.pathofexile.com/developer/docs/reference#currencyexchange'
export const GOLD_FEE_SOURCE_NAME = 'poe2db'
export const GOLD_FEE_SOURCE_PAGE_URL = 'https://poe2db.tw/Currency_Exchange'
/** Only linked (`itemWikiUrl`), no data or texts come from there. */
export const WIKI_NAME = 'Path of Exile 2 Wiki'
export const WIKI_URL = 'https://www.poe2wiki.net'

export const TRADE_TOTAL_MATCHES_CAP = 10000

export function isExchangeProvider(value: unknown): value is ExchangeProviderName {
  return typeof value === 'string' && (EXCHANGE_PROVIDERS as string[]).includes(value)
}

export const POE2SCOUT_CATEGORY_BY_TYPE: Record<ExchangeType, string> = {
  Currency: 'currency',
  Fragments: 'fragments',
  Abyss: 'abyss',
  UncutGems: 'uncutgems',
  LineageSupportGems: 'lineagesupportgems',
  Essences: 'essences',
  SoulCores: 'ultimatum',
  Idols: 'idol',
  Runes: 'runes',
  Ritual: 'ritual',
  Expedition: 'expedition',
  Delirium: 'delirium',
  Breach: 'breach',
  Verisium: 'verisium',
  Forgemarks: 'forgemarks',
  UniqueWeapons: 'weapon',
  UniqueArmours: 'armour',
  UniqueAccessories: 'accessory',
  UniqueFlasks: 'flask',
  UniqueCharms: 'flask',
  UniqueJewels: 'jewel',
  UniqueSanctumRelics: 'sanctum',
  UniqueTablets: 'map',
  PrecursorTablets: 'map',
  TrackedItems: 'trackeditems'
}

// Typical PoE2 currencies to preselect by default
export const DEFAULT_CURRENCY_IDS = [
  'exalted',
  'chaos',
  'vaal',
  'regal',
  'alch',
  'transmute'
]

// Quick-pick buttons shown in the currency picker
export const QUICK_PICK_CURRENCY_IDS = [
  'divine',
  ...DEFAULT_CURRENCY_IDS,
  'annul',
  'mirror',
  'aug',
  'chance'
]

export const DEFAULT_TARGET_ID = 'exalted'

// Mirror distorts linear charts a lot; flagged for UI hint
export const EXTREME_VALUE_IDS = new Set(['mirror', 'mirror-shard', 'fracturing-orb'])

// Snapshot storage
export const DEFAULT_SNAPSHOT_INTERVAL_MINUTES = 60
export const SNAPSHOT_BUCKET_MS = DEFAULT_SNAPSHOT_INTERVAL_MINUTES * 60 * 1000
export const DEFAULT_SNAPSHOT_RETENTION_DAYS = 125
export const SNAPSHOT_DAY_MS = 24 * 60 * 60 * 1000

export function snapshotBucketMs(intervalMinutes: number): number {
  const minutes = Number.isFinite(intervalMinutes) && intervalMinutes >= 1
    ? Math.floor(intervalMinutes)
    : DEFAULT_SNAPSHOT_INTERVAL_MINUTES
  return minutes * 60 * 1000
}

export function snapshotBucket(ts: number, bucketMs: number = SNAPSHOT_BUCKET_MS): number {
  const step = Number.isFinite(bucketMs) && bucketMs > 0 ? bucketMs : SNAPSHOT_BUCKET_MS
  return Math.floor(ts / step) * step
}

export function formatSnapshotIntervalLabel(intervalMinutes: number): string {
  const minutes = Number.isFinite(intervalMinutes) && intervalMinutes >= 1
    ? Math.floor(intervalMinutes)
    : DEFAULT_SNAPSHOT_INTERVAL_MINUTES
  if (minutes % 60 === 0) return `${minutes / 60} h`
  return `${minutes} min`
}

export const RANGE_MODES = ['24h', '3d', '7d', '30d', '90d', 'all'] as const
export type RangeMode = typeof RANGE_MODES[number]

/**
 * Ranges of change-only views (watchlist, mini view, market table, market map):
 * the chart ranges plus short ranges that compare the latest snapshot with the
 * one at the range start (`1h` = the previous snapshot at the default interval).
 */
export const CHANGE_RANGE_MODES = ['1h', '6h', ...RANGE_MODES] as const
export type ChangeRangeMode = typeof CHANGE_RANGE_MODES[number]
export const SHORT_RANGE_MODES = ['1h', '6h'] as const satisfies readonly ChangeRangeMode[]
export type ShortRangeMode = typeof SHORT_RANGE_MODES[number]

const HOUR_MS = 60 * 60 * 1000

export function isExchangeType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && (EXCHANGE_TYPES as readonly string[]).includes(value)
}

export function isRangeMode(value: unknown): value is RangeMode {
  return typeof value === 'string' && (RANGE_MODES as readonly string[]).includes(value)
}

export function isChangeRangeMode(value: unknown): value is ChangeRangeMode {
  return typeof value === 'string' && (CHANGE_RANGE_MODES as readonly string[]).includes(value)
}

export function isShortRangeMode(value: unknown): value is ShortRangeMode {
  return typeof value === 'string' && (SHORT_RANGE_MODES as readonly string[]).includes(value)
}

export function rangeModeToMs(range: ChangeRangeMode): number | null {
  switch (range) {
    case '1h': return HOUR_MS
    case '6h': return 6 * HOUR_MS
    case '24h': return SNAPSHOT_DAY_MS
    case '3d': return 3 * SNAPSHOT_DAY_MS
    case '7d': return 7 * SNAPSHOT_DAY_MS
    case '30d': return 30 * SNAPSHOT_DAY_MS
    case '90d': return 90 * SNAPSHOT_DAY_MS
    case 'all': return null
  }
}

export const TRADE_PRICE_METHODS = ['trimmed', 'median', 'min'] as const
export type TradePriceMethod = typeof TRADE_PRICE_METHODS[number]
export const DEFAULT_TRADE_PRICE_METHOD: TradePriceMethod = 'trimmed'
export const DEFAULT_TRADE_PRICE_SAMPLE_SIZE = 20
export const MAX_TRADE_PRICE_SAMPLE_SIZE = 50
export const DEFAULT_TRADE_MIN_LISTING_AGE_SECONDS = 30
export const TRADE_ESTIMATE_TRIM_FRACTION = 0.25
