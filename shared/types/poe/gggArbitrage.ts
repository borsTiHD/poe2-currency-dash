import type { ExchangeType } from './exchange'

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
