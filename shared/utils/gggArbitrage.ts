import type { GggArbitrageCurrency, GggArbitrageReferenceRates, GggArbitrageResponse, GggArbitrageRow, GggArbitrageWindow } from '../types/poe'
import { GGG_LEG_STATS_HOURS, collectGggArbitrageLegs } from './gggArbitrageLegs'
import { GGG_HOUR_MS, gggPairSides } from './gggItemSeries'
import type { GggHourRow } from './gggItemSeries'

export const GGG_ARBITRAGE_CURRENCIES: GggArbitrageCurrency[] = ['exalted', 'divine', 'chaos']
export const GGG_ARBITRAGE_WINDOWS: GggArbitrageWindow[] = [1, 3, 6, 12, 24]
/** Windows compared for the history: the latest one plus this many before it. */
export const GGG_ARBITRAGE_LOOKBACK = 5

/** Totals of an item against one main currency in one window. */
export interface GggRefLeg {
  volSelf: number
  volRef: number
  /** Lowest / highest order ratio (ref per 1 self) seen in the window. */
  low: number | null
  high: number | null
}

export type GggRefBook = Map<number, Map<number, GggRefLeg>>
export type GggArbitrageIndexes = Record<GggArbitrageCurrency, number>

/** Folds the pair rows of one window into legs of every item against the given main currencies. */
export function buildGggRefBook(hours: Iterable<number[][]>, refs: ReadonlySet<number>): GggRefBook {
  const book: GggRefBook = new Map()
  for (const pairs of hours) {
    for (const row of pairs) {
      for (const side of gggPairSides(row)) {
        if (!refs.has(side.partner)) continue
        let legs = book.get(side.self)
        if (!legs) {
          legs = new Map()
          book.set(side.self, legs)
        }
        const leg = legs.get(side.partner) ?? { volSelf: 0, volRef: 0, low: null, high: null }
        leg.volSelf += side.volSelf
        leg.volRef += side.volPartner
        if (side.low !== null) leg.low = leg.low === null ? side.low : Math.min(leg.low, side.low)
        if (side.high !== null) leg.high = leg.high === null ? side.high : Math.max(leg.high, side.high)
        legs.set(side.partner, leg)
      }
    }
  }
  return book
}

export function legRate(leg: GggRefLeg | undefined): number | null {
  return leg && leg.volSelf > 0 && leg.volRef > 0 ? leg.volRef / leg.volSelf : null
}

function legSpan(leg: GggRefLeg): number | null {
  return leg.low !== null && leg.high !== null && leg.low > 0 ? leg.high / leg.low : null
}

/** `to` per 1 `from` in the window. */
export function bookRate(book: GggRefBook, refs: GggArbitrageIndexes, from: GggArbitrageCurrency, to: GggArbitrageCurrency): number | null {
  return legRate(book.get(refs[from])?.get(refs[to]))
}

export interface GggArbitrageObservation {
  self: number
  via: GggArbitrageCurrency
  /** Base per 1 item, traded directly. */
  direct: number
  /** Base per 1 item, traded against the detour currency and converted with the window's detour/base rate. */
  indirect: number
  deviation: number
  volumeDirect: number
  volumeLeg: number
  spanDirect: number | null
  spanLeg: number | null
}

/**
 * Direct base rate of every item vs. the detour over each of the other main currencies (both legs as
 * volume weighted averages of the same window). The main currencies themselves are left out.
 */
export function gggArbitrageObservations(book: GggRefBook, refs: GggArbitrageIndexes, base: GggArbitrageCurrency): GggArbitrageObservation[] {
  const routes = GGG_ARBITRAGE_CURRENCIES.filter(currency => currency !== base)
  const routeRate = new Map(routes.map(route => [route, bookRate(book, refs, route, base)]))
  const mains = new Set(Object.values(refs))
  const out: GggArbitrageObservation[] = []
  for (const [self, legs] of book) {
    if (mains.has(self)) continue
    const directLeg = legs.get(refs[base])
    const direct = legRate(directLeg)
    if (!directLeg || direct === null) continue
    for (const via of routes) {
      const leg = legs.get(refs[via])
      const rate = legRate(leg)
      const basePerRoute = routeRate.get(via) ?? null
      if (!leg || rate === null || basePerRoute === null) continue
      const indirect = rate * basePerRoute
      out.push({
        self,
        via,
        direct,
        indirect,
        deviation: direct / indirect - 1,
        volumeDirect: directLeg.volRef,
        volumeLeg: leg.volRef * basePerRoute,
        spanDirect: legSpan(directLeg),
        spanLeg: legSpan(leg)
      })
    }
  }
  return out
}

export function gggArbitrageReference(book: GggRefBook, refs: GggArbitrageIndexes): GggArbitrageReferenceRates {
  return {
    exaltedPerDivine: bookRate(book, refs, 'divine', 'exalted'),
    chaosPerDivine: bookRate(book, refs, 'divine', 'chaos'),
    exaltedPerChaos: bookRate(book, refs, 'chaos', 'exalted')
  }
}

/** First hour (epoch ms) that `buildGggArbitrage` needs for a window. */
export function gggArbitrageSince(latestHour: number, windowHours: GggArbitrageWindow): number {
  return latestHour + GGG_HOUR_MS - Math.max((GGG_ARBITRAGE_LOOKBACK + 1) * windowHours, GGG_LEG_STATS_HOURS) * GGG_HOUR_MS
}

export type GggArbitrageEntry = Omit<GggArbitrageRow, 'metadataId' | 'name' | 'id' | 'type' | 'image'> & { self: number }
export type GggArbitrageResult = Omit<GggArbitrageResponse, 'league' | 'status' | 'rows'> & { rows: GggArbitrageEntry[] }

/** Evaluates the hour rows since `gggArbitrageSince` (oldest first), null without a comparable item in the newest window. */
export function buildGggArbitrage(hourRows: GggHourRow[], refs: GggArbitrageIndexes, base: GggArbitrageCurrency, windowHours: GggArbitrageWindow, latestHour: number): GggArbitrageResult | null {
  const refSet = new Set(Object.values(refs))
  const windowMs = windowHours * GGG_HOUR_MS
  const books: GggRefBook[] = []
  const windows: GggArbitrageObservation[][] = []
  for (let index = 0; index <= GGG_ARBITRAGE_LOOKBACK; index++) {
    const end = latestHour + GGG_HOUR_MS - index * windowMs
    const rows = hourRows.filter(row => row.hour >= end - windowMs && row.hour < end)
    if (!rows.length) break
    const book = buildGggRefBook(rows.map(row => row.pairs), refSet)
    books.push(book)
    windows.push(gggArbitrageObservations(book, refs, base))
  }
  const latest = windows[0] ?? []
  if (!latest.length) return null

  const latestBook = windowHours === 1
    ? books[0]!
    : buildGggRefBook(hourRows.filter(row => row.hour === latestHour).map(row => row.pairs), refSet)
  const latestRates = new Map(gggArbitrageObservations(latestBook, refs, base)
    .map(entry => [`${entry.self}|${entry.via}`, { direct: entry.direct, indirect: entry.indirect }]))

  const statsRows = hourRows.filter(row => row.hour > latestHour - GGG_LEG_STATS_HOURS * GGG_HOUR_MS)
  const legs = collectGggArbitrageLegs(statsRows, refSet, latestHour + GGG_HOUR_MS - windowMs)
  const byKey = windows.map(list => new Map(list.map(entry => [`${entry.self}|${entry.via}`, entry.deviation])))

  return {
    base,
    windowHours,
    latestHour,
    windowStart: latestHour + GGG_HOUR_MS - windowMs,
    windows: windows.length,
    reference: gggArbitrageReference(books[0]!, refs),
    latestReference: gggArbitrageReference(latestBook, refs),
    mainLegs: Object.fromEntries(GGG_ARBITRAGE_CURRENCIES.flatMap((currency) => {
      const leg = currency === base ? undefined : legs.get(refs[currency])?.get(refs[base])
      return leg ? [[currency, leg]] : []
    })),
    statsHours: statsRows.length,
    rows: latest.flatMap((entry): GggArbitrageEntry[] => {
      const direct = legs.get(entry.self)?.get(refs[base])
      const detour = legs.get(entry.self)?.get(refs[entry.via])
      if (!direct || !detour) return []
      const key = `${entry.self}|${entry.via}`
      return [{
        self: entry.self,
        via: entry.via,
        direct: entry.direct,
        indirect: entry.indirect,
        deviation: entry.deviation * 100,
        history: byKey.map((map) => {
          const value = map.get(key)
          return value === undefined ? null : value * 100
        }),
        volumeDirect: entry.volumeDirect,
        volumeLeg: entry.volumeLeg,
        latest: latestRates.get(key) ?? null,
        legs: { direct, detour },
        spanDirect: entry.spanDirect,
        spanLeg: entry.spanLeg
      }]
    })
  }
}
