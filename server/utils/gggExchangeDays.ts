import { and, asc, eq, gte, lt, max, sum } from 'drizzle-orm'
import { useDb } from '~~/server/utils/db'
import { readGggLeagueCursor } from '~~/server/utils/gggExchangeStore'
import {
  aggregateGggHours,
  GGG_DAY_MS,
  GGG_HOUR_MS,
  partnerTotalsFromRow,
  partnerTotalsToRow,
  utcDayStart
} from '~~/server/utils/gggItemSeries'

const INSERT_CHUNK = 200

export interface GggHourRow {
  hour: number
  pairs: number[][]
}

/** Stored hours of a league in `[fromMs, toMs)` (epoch ms), oldest first. */
export async function readGggHourRows(league: string, fromMs: number, toMs = Number.MAX_SAFE_INTEGER): Promise<GggHourRow[]> {
  const { db, tables: { gggExchangeHours } } = await useDb()
  const rows = await db
    .select({ hour: gggExchangeHours.hour, pairs: gggExchangeHours.pairs })
    .from(gggExchangeHours)
    .where(and(eq(gggExchangeHours.league, league), gte(gggExchangeHours.hour, fromMs), lt(gggExchangeHours.hour, toMs)))
    .orderBy(asc(gggExchangeHours.hour))
  return rows.map(row => ({ hour: Number(row.hour), pairs: Array.isArray(row.pairs) ? row.pairs : [] }))
}

/** Start of the newest rolled up UTC day of a league (epoch ms), null before the first rollup. */
export async function readGggDayCursor(league: string): Promise<number | null> {
  const { db, tables: { gggExchangeItemDays } } = await useDb()
  const [row] = await db
    .select({ last: max(gggExchangeItemDays.day) })
    .from(gggExchangeItemDays)
    .where(eq(gggExchangeItemDays.league, league))
  return row?.last === null || row?.last === undefined ? null : Number(row.last)
}

/** Start of the oldest stored hour of a league (epoch ms), null without stored hours. */
export async function readGggFirstHour(league: string): Promise<number | null> {
  const { db, tables: { gggExchangeHours } } = await useDb()
  const [row] = await db
    .select({ hour: gggExchangeHours.hour })
    .from(gggExchangeHours)
    .where(eq(gggExchangeHours.league, league))
    .orderBy(asc(gggExchangeHours.hour))
    .limit(1)
  return row ? Number(row.hour) : null
}

async function storeGggItemDay(league: string, day: number, hours: GggHourRow[]): Promise<number> {
  const { db, tables: { gggExchangeItemDays } } = await useDb()
  const values = [...aggregateGggHours(hours.map(hour => hour.pairs))].map(([idx, partners]) => {
    const rows = [...partners.values()].map(partnerTotalsToRow)
    return { league, day, idx, bytes: Buffer.byteLength(JSON.stringify(rows)), partners: rows }
  })
  await db.delete(gggExchangeItemDays).where(and(eq(gggExchangeItemDays.league, league), eq(gggExchangeItemDays.day, day)))
  for (let start = 0; start < values.length; start += INSERT_CHUNK) {
    await db.insert(gggExchangeItemDays).values(values.slice(start, start + INSERT_CHUNK))
  }
  return values.length
}

/**
 * Folds every completed UTC day of stored hours into one row per item (totals per partner), so item
 * views over long ranges read a few small rows instead of parsing every hour. At most `maxDays` per call.
 */
export async function rollupGggDays(league: string, maxDays = 31): Promise<number> {
  const lastHour = await readGggLeagueCursor(league)
  if (lastHour === null) return 0
  const cursor = await readGggDayCursor(league)
  const first = cursor === null ? await readGggFirstHour(league) : cursor + GGG_DAY_MS
  if (first === null) return 0
  let day = cursor === null ? utcDayStart(first) : first
  let rolled = 0
  for (; day + GGG_DAY_MS - GGG_HOUR_MS <= lastHour && rolled < maxDays; day += GGG_DAY_MS) {
    const hours = await readGggHourRows(league, day, day + GGG_DAY_MS)
    await storeGggItemDay(league, day, hours)
    rolled++
  }
  return rolled
}

export interface GggItemDayRow {
  day: number
  partners: number[][]
}

export async function readGggItemDays(league: string, idx: number, fromDay: number): Promise<GggItemDayRow[]> {
  const { db, tables: { gggExchangeItemDays } } = await useDb()
  const rows = await db
    .select({ day: gggExchangeItemDays.day, partners: gggExchangeItemDays.partners })
    .from(gggExchangeItemDays)
    .where(and(eq(gggExchangeItemDays.league, league), eq(gggExchangeItemDays.idx, idx), gte(gggExchangeItemDays.day, fromDay)))
    .orderBy(asc(gggExchangeItemDays.day))
  return rows.map(row => ({ day: Number(row.day), partners: Array.isArray(row.partners) ? row.partners : [] }))
}

/**
 * Average traded units per day of one item over up to `maxDays` rolled up UTC days that end before the day of
 * `beforeMs`. Days before the league's first full stored day are left out, rolled up days without a row for the
 * item count as zero. Null when fewer than `minDays` days are available.
 */
export async function readGggItemDailyAverage(
  league: string,
  idx: number,
  beforeMs: number,
  maxDays: number,
  minDays: number
): Promise<{ average: number, days: number } | null> {
  const [firstHour, dayCursor] = await Promise.all([readGggFirstHour(league), readGggDayCursor(league)])
  if (firstHour === null || dayCursor === null) return null
  const end = utcDayStart(beforeMs)
  const firstFullDay = utcDayStart(firstHour) === firstHour ? firstHour : utcDayStart(firstHour) + GGG_DAY_MS
  const from = Math.max(end - maxDays * GGG_DAY_MS, firstFullDay)
  const last = Math.min(end - GGG_DAY_MS, dayCursor)
  if (last < from) return null
  const days = (last - from) / GGG_DAY_MS + 1
  if (days < minDays) return null
  let total = 0
  for (const row of await readGggItemDays(league, idx, from)) {
    if (row.day > last) continue
    for (const partner of row.partners) total += partnerTotalsFromRow(partner)?.volSelf ?? 0
  }
  return { average: total / days, days }
}

/** Size of the day rollups per league (JSON payload). */
export async function readGggDayBytes(): Promise<Map<string, number>> {
  const { db, tables: { gggExchangeItemDays } } = await useDb()
  const rows = await db
    .select({ league: gggExchangeItemDays.league, bytes: sum(gggExchangeItemDays.bytes) })
    .from(gggExchangeItemDays)
    .groupBy(gggExchangeItemDays.league)
  return new Map(rows.map(row => [row.league, Number(row.bytes ?? 0)]))
}

export async function pruneGggItemDays(options: { before: number, leagues?: string[] }): Promise<void> {
  const { db, tables: { gggExchangeItemDays } } = await useDb()
  await db.delete(gggExchangeItemDays).where(lt(gggExchangeItemDays.day, utcDayStart(options.before)))
  for (const league of options.leagues ?? []) {
    await db.delete(gggExchangeItemDays).where(eq(gggExchangeItemDays.league, league))
  }
}
