import type { GggArbitrageResponse, GggArbitrageRoute, GggArbitrageRow, GggArbitrageWindow } from '~~/shared/types/poe'
import { GGG_REFERENCE_ITEM_IDS } from '~~/shared/utils/gggItems'
import { useDb } from '~~/server/utils/db'
import { resolveGggExchangeEnabled } from '~~/server/utils/gggExchange'
import { readGggHourRows } from '~~/server/utils/gggExchangeDays'
import { readGggLeagueCursor } from '~~/server/utils/gggExchangeStore'
import { resolveGggPartnerLines } from '~~/server/utils/gggItemLookup'
import { GGG_HOUR_MS, gggPairSides } from '~~/server/utils/gggItemSeries'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'

/** Windows compared for the streak: the latest one plus this many before it. */
export const GGG_ARBITRAGE_LOOKBACK = 5
/** Deviation (fraction) a window needs to count towards a streak. */
export const GGG_ARBITRAGE_STREAK_MIN = 0.05
const CACHE_MAX_ENTRIES = 30

/** Totals of item `self` against reference `ref` in one window. */
export interface GggRefLeg {
  volSelf: number
  volRef: number
  /** Lowest / highest order ratio (ref per 1 self) seen in the window. */
  low: number | null
  high: number | null
}

export type GggRefBook = Map<number, Map<number, GggRefLeg>>

/** Folds the pair rows of one window into legs of every item against the given reference items. */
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

function legRate(leg: GggRefLeg | undefined): number | null {
  return leg && leg.volSelf > 0 && leg.volRef > 0 ? leg.volRef / leg.volSelf : null
}

function legSpan(leg: GggRefLeg): number | null {
  return leg.low !== null && leg.high !== null && leg.low > 0 ? leg.high / leg.low : null
}

export interface GggArbitrageIndexes {
  exalted: number
  divine: number
  chaos: number
}

export interface GggArbitrageObservation {
  self: number
  via: GggArbitrageRoute
  /** Exalted per 1 item, traded directly. */
  direct: number
  /** Exalted per 1 item, traded against the route currency and converted with the window's route/Exalted rate. */
  indirect: number
  deviation: number
  volumeDirectEx: number
  volumeLegEx: number
  spanDirect: number | null
  spanLeg: number | null
}

/**
 * Direct Exalted rate of every item vs. the detour over Divine or Chaos (both legs as volume weighted
 * averages of the same window). The reference currencies themselves are left out.
 */
export function gggArbitrageObservations(book: GggRefBook, refs: GggArbitrageIndexes): GggArbitrageObservation[] {
  const routeRate: Record<GggArbitrageRoute, number | null> = {
    divine: legRate(book.get(refs.divine)?.get(refs.exalted)),
    chaos: legRate(book.get(refs.chaos)?.get(refs.exalted))
  }
  const out: GggArbitrageObservation[] = []
  for (const [self, legs] of book) {
    if (self === refs.exalted || self === refs.divine || self === refs.chaos) continue
    const directLeg = legs.get(refs.exalted)
    const direct = legRate(directLeg)
    if (!directLeg || direct === null) continue
    for (const via of ['divine', 'chaos'] as const) {
      const leg = legs.get(refs[via])
      const rate = legRate(leg)
      const exPerRoute = routeRate[via]
      if (!leg || rate === null || exPerRoute === null) continue
      const indirect = rate * exPerRoute
      out.push({
        self,
        via,
        direct,
        indirect,
        deviation: direct / indirect - 1,
        volumeDirectEx: directLeg.volRef,
        volumeLegEx: leg.volRef * exPerRoute,
        spanDirect: legSpan(directLeg),
        spanLeg: legSpan(leg)
      })
    }
  }
  return out
}

/** Consecutive windows (newest first) whose deviation exceeds the threshold with the same sign. */
export function gggArbitrageStreak(deviations: Array<number | null>, threshold = GGG_ARBITRAGE_STREAK_MIN): number {
  const [first] = deviations
  if (first === undefined || first === null || Math.abs(first) <= threshold) return 0
  let streak = 0
  for (const value of deviations) {
    if (value === null || Math.abs(value) <= threshold || Math.sign(value) !== Math.sign(first)) break
    streak++
  }
  return streak
}

export function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

function quantile(values: number[], q: number): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!
}

const cache = new Map<string, GggArbitrageResponse>()

async function readIndexes(): Promise<{ byMetadata: Map<string, number>, byIdx: Map<number, string> }> {
  const { db, tables: { gggExchangeItems } } = await useDb()
  const rows = await db.select().from(gggExchangeItems)
  return {
    byMetadata: new Map(rows.map(row => [row.metadataId, Number(row.idx)])),
    byIdx: new Map(rows.map(row => [Number(row.idx), row.metadataId]))
  }
}

/**
 * Experimental: direct Exalted rate vs. the detour over Divine/Chaos for the newest window of the
 * recorded GGG exchange hours, with the streak over the previous windows. Only stored data; the
 * numbers are hourly volume weighted averages, not executable prices.
 */
export async function readGggArbitrage(league: string, windowHours: GggArbitrageWindow, now = Date.now()): Promise<GggArbitrageResponse> {
  const empty = (status: GggArbitrageResponse['status'], latestHour: number | null = null): GggArbitrageResponse => ({
    league, status, windowHours, latestHour, windowStart: null, windows: 0, reference: null, summary: null, rows: []
  })
  if (!resolveGggExchangeEnabled()) return empty('disabled')
  const recorded = await resolveRecordedLeagues()
  if (recorded && !recorded.includes(league)) return empty('notRecorded')
  const latestHour = await readGggLeagueCursor(league)
  if (latestHour === null) return empty('empty')
  const key = `${league}\u0000${windowHours}\u0000${latestHour}`
  const cached = cache.get(key)
  if (cached) return cached

  const { byMetadata, byIdx } = await readIndexes()
  const refs = {
    exalted: byMetadata.get(GGG_REFERENCE_ITEM_IDS.exalted),
    divine: byMetadata.get(GGG_REFERENCE_ITEM_IDS.divine),
    chaos: byMetadata.get(GGG_REFERENCE_ITEM_IDS.chaos)
  }
  if (refs.exalted === undefined || refs.divine === undefined || refs.chaos === undefined) return empty('empty', latestHour)
  const indexes = refs as GggArbitrageIndexes
  const refSet = new Set([indexes.exalted, indexes.divine, indexes.chaos])

  const windowMs = windowHours * GGG_HOUR_MS
  const firstStart = latestHour + GGG_HOUR_MS - (GGG_ARBITRAGE_LOOKBACK + 1) * windowMs
  const hourRows = await readGggHourRows(league, firstStart)
  const windows: GggArbitrageObservation[][] = []
  const books: GggRefBook[] = []
  for (let index = 0; index <= GGG_ARBITRAGE_LOOKBACK; index++) {
    const end = latestHour + GGG_HOUR_MS - index * windowMs
    const rows = hourRows.filter(row => row.hour >= end - windowMs && row.hour < end)
    const book = buildGggRefBook(rows.map(row => row.pairs), refSet)
    books.push(book)
    windows.push(rows.length ? gggArbitrageObservations(book, indexes) : [])
  }
  const latest = windows[0] ?? []
  if (!latest.length) return empty('empty', latestHour)

  const byKey = windows.map(list => new Map(list.map(entry => [`${entry.self}|${entry.via}`, entry.deviation])))
  const routeMedian: Record<GggArbitrageRoute, number | null> = {
    divine: median(latest.filter(entry => entry.via === 'divine').map(entry => entry.deviation)),
    chaos: median(latest.filter(entry => entry.via === 'chaos').map(entry => entry.deviation))
  }
  const lines = await resolveGggPartnerLines(league, [...new Set(latest.map(entry => byIdx.get(entry.self)).filter((id): id is string => Boolean(id)))], now)
  const rows: GggArbitrageRow[] = []
  for (const entry of latest) {
    const metadataId = byIdx.get(entry.self)
    if (!metadataId) continue
    const line = lines.get(metadataId)
    const key = `${entry.self}|${entry.via}`
    rows.push({
      metadataId,
      name: line?.name ?? metadataId,
      ...(line?.id ? { id: line.id } : {}),
      ...(line?.type ? { type: line.type } : {}),
      ...(line?.image ? { image: line.image } : {}),
      via: entry.via,
      direct: entry.direct,
      indirect: entry.indirect,
      deviation: entry.deviation * 100,
      volumeDirectEx: entry.volumeDirectEx,
      volumeLegEx: entry.volumeLegEx,
      spanDirect: entry.spanDirect,
      spanLeg: entry.spanLeg,
      streak: gggArbitrageStreak(byKey.map(map => map.get(key) ?? null))
    })
  }

  const latestBook = books[0]!
  const divEx = legRate(latestBook.get(indexes.divine)?.get(indexes.exalted))
  const divChaos = legRate(latestBook.get(indexes.divine)?.get(indexes.chaos))
  const chaosEx = legRate(latestBook.get(indexes.chaos)?.get(indexes.exalted))
  const deviations = latest.map(entry => entry.deviation)
  const response: GggArbitrageResponse = {
    league,
    status: 'ok',
    windowHours,
    latestHour,
    windowStart: latestHour + GGG_HOUR_MS - windowMs,
    windows: windows.filter(list => list.length).length,
    reference: divEx !== null && divChaos !== null && chaosEx !== null
      ? { direct: divEx, viaChaos: divChaos * chaosEx, deviation: (divEx / (divChaos * chaosEx) - 1) * 100 }
      : null,
    summary: {
      count: latest.length,
      medianDeviation: (median(deviations) ?? 0) * 100,
      p90AbsDeviation: (quantile(deviations.map(Math.abs), 0.9) ?? 0) * 100,
      negativeShare: deviations.filter(value => value < 0).length / deviations.length,
      medianByRoute: {
        divine: routeMedian.divine === null ? null : routeMedian.divine * 100,
        chaos: routeMedian.chaos === null ? null : routeMedian.chaos * 100
      }
    },
    rows
  }
  cache.set(key, response)
  while (cache.size > CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value as string)
  return response
}

export function resetGggArbitrageCacheForTests(): void {
  cache.clear()
}
