import type { ExchangeType } from './poe'

export const EXCHANGE_TYPES: ExchangeType[] = [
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
  'Verisium'
]

// Typical PoE2 currencies to preselect by default
export const DEFAULT_CURRENCY_IDS = [
  'divine',
  'exalted',
  'chaos',
  'vaal',
  'annul',
  'mirror'
]

// Quick-pick buttons shown in the currency picker
export const QUICK_PICK_CURRENCY_IDS = [
  ...DEFAULT_CURRENCY_IDS,
  'regal',
  'alch',
  'aug',
  'transmute',
  'chance'
]

export const DEFAULT_TARGET_ID = 'divine'

// Mirror distorts linear charts a lot; flagged for UI hint
export const EXTREME_VALUE_IDS = new Set(['mirror', 'mirror-shard', 'fracturing-orb'])

// How long server-side cached responses are considered fresh (seconds)
export const EXCHANGE_CACHE_MAX_AGE = 10 * 60 // 10 min
export const LEAGUES_CACHE_MAX_AGE = 6 * 60 * 60 // 6 h

// Snapshot storage
export const SNAPSHOT_BUCKET_MS = 30 * 60 * 1000 // 30 minutes
export const SNAPSHOT_MAX_POINTS = 4000 // ~83 days at 30-min cadence

export function snapshotBucket(ts: number): number {
  return Math.floor(ts / SNAPSHOT_BUCKET_MS) * SNAPSHOT_BUCKET_MS
}
