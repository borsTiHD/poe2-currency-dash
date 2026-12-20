import { and, count, desc, eq, inArray, lt, max, min } from 'drizzle-orm'
import { useDb } from '~~/server/utils/db'
import type { GggPairRow } from '~~/server/utils/gggExchange'
import type { GggExchangeLeagueStatus, SchedulerRunDiagnostic } from '~~/shared/types/poe'

export interface GggLeagueHourSummary {
  league: string
  hours: number
  firstHour: number | null
  lastHour: number | null
}

/** Newest stored exchange hour of a league (epoch ms), null before the first run. */
export async function readGggLeagueCursor(league: string): Promise<number | null> {
  const { db, tables: { gggExchangeHours } } = await useDb()
  const [row] = await db
    .select({ last: max(gggExchangeHours.hour) })
    .from(gggExchangeHours)
    .where(eq(gggExchangeHours.league, league))
  return row?.last === null || row?.last === undefined ? null : Number(row.last)
}

/** Stable small integer per metadata id, so stored pair rows stay compact. */
export async function ensureGggItemIndexes(ids: Iterable<string>): Promise<Map<string, number>> {
  const { db, tables: { gggExchangeItems } } = await useDb()
  const wanted = [...new Set(ids)]
  const rows = await db.select().from(gggExchangeItems)
  const index = new Map(rows.map(row => [row.metadataId, Number(row.idx)]))
  const missing = wanted.filter(id => !index.has(id))
  if (!missing.length) return index
  let next = rows.reduce((highest, row) => Math.max(highest, Number(row.idx)), -1) + 1
  const values = missing.map(metadataId => ({ idx: next++, metadataId }))
  await db.insert(gggExchangeItems).values(values).onConflictDoNothing()
  const fresh = await db.select().from(gggExchangeItems).where(inArray(gggExchangeItems.metadataId, missing))
  for (const row of fresh) index.set(row.metadataId, Number(row.idx))
  return index
}

export function toStoredGggRows(rows: GggPairRow[], index: Map<string, number>): number[][] {
  const out: number[][] = []
  for (const row of rows) {
    const a = index.get(row.a)
    const b = index.get(row.b)
    if (a === undefined || b === undefined) continue
    out.push([a, b, ...row.values])
  }
  return out
}

/** Stores one exchange hour of a league (also with zero pairs, so the cursor moves on). */
export async function storeGggExchangeHour(league: string, hourMs: number, pairs: number[][]): Promise<void> {
  const { db, tables: { gggExchangeHours } } = await useDb()
  await db
    .insert(gggExchangeHours)
    .values({ league, hour: hourMs, pairCount: pairs.length, pairs })
    .onConflictDoUpdate({
      target: [gggExchangeHours.league, gggExchangeHours.hour],
      set: { pairCount: pairs.length, pairs }
    })
}

export async function readGggLeagueSummaries(): Promise<GggLeagueHourSummary[]> {
  const { db, tables: { gggExchangeHours } } = await useDb()
  const rows = await db
    .select({
      league: gggExchangeHours.league,
      hours: count(),
      firstHour: min(gggExchangeHours.hour),
      lastHour: max(gggExchangeHours.hour)
    })
    .from(gggExchangeHours)
    .groupBy(gggExchangeHours.league)
  return rows.map(row => ({
    league: row.league,
    hours: Number(row.hours),
    firstHour: row.firstHour === null ? null : Number(row.firstHour),
    lastHour: row.lastHour === null ? null : Number(row.lastHour)
  }))
}

export async function readGggLeagueStatuses(latestPublishedHourMs: number): Promise<GggExchangeLeagueStatus[]> {
  const { db, tables: { gggExchangeHours } } = await useDb()
  const summaries = await readGggLeagueSummaries()
  const statuses: GggExchangeLeagueStatus[] = []
  for (const summary of summaries) {
    const [latest] = summary.lastHour === null
      ? []
      : await db
          .select({ pairCount: gggExchangeHours.pairCount })
          .from(gggExchangeHours)
          .where(and(eq(gggExchangeHours.league, summary.league), eq(gggExchangeHours.hour, summary.lastHour)))
          .orderBy(desc(gggExchangeHours.hour))
          .limit(1)
    statuses.push({
      ...summary,
      lastPairCount: latest ? Number(latest.pairCount) : null,
      behindHours: summary.lastHour === null ? null : Math.max(0, Math.round((latestPublishedHourMs - summary.lastHour) / 3_600_000))
    })
  }
  return statuses.sort((a, b) => a.league.localeCompare(b.league))
}

export async function countGggItems(): Promise<number> {
  const { db, tables: { gggExchangeItems } } = await useDb()
  const [row] = await db.select({ n: count() }).from(gggExchangeItems)
  return Number(row?.n ?? 0)
}

export async function readGggLastRun(task: string): Promise<SchedulerRunDiagnostic | null> {
  const { db, tables: { schedulerDiagnostics } } = await useDb()
  const [row] = await db.select().from(schedulerDiagnostics).where(eq(schedulerDiagnostics.task, task)).limit(1)
  if (!row) return null
  const details = row.details && typeof row.details === 'object' ? row.details : { durationMs: 0, results: [] }
  return {
    task: row.task,
    startedAt: Number(row.startedAt),
    finishedAt: Number(row.finishedAt),
    status: row.status,
    ...details,
    results: Array.isArray(details.results) ? details.results : []
  }
}

export interface GggPruneResult {
  removedLeagues: string[]
}

/**
 * Drops exchange hours older than the retention and, when the recorded leagues are known,
 * leagues that are no longer recorded once their newest hour passed the grace period.
 */
export async function pruneGggExchange(options: {
  now: number
  retentionMs: number
  graceMs: number
  recordedLeagues: string[] | null
}): Promise<GggPruneResult> {
  const { db, tables: { gggExchangeHours } } = await useDb()
  await db.delete(gggExchangeHours).where(lt(gggExchangeHours.hour, options.now - options.retentionMs))
  const removedLeagues: string[] = []
  if (!options.recordedLeagues) return { removedLeagues }
  const recorded = new Set(options.recordedLeagues)
  for (const summary of await readGggLeagueSummaries()) {
    if (recorded.has(summary.league)) continue
    if (summary.lastHour !== null && summary.lastHour >= options.now - options.graceMs) continue
    await db.delete(gggExchangeHours).where(eq(gggExchangeHours.league, summary.league))
    removedLeagues.push(summary.league)
  }
  return { removedLeagues }
}
