import { and, count, desc, eq, gt, inArray, lt, max, min, sum } from 'drizzle-orm'
import { useDb } from '~~/server/utils/db'
import type { GggPairRow } from '~~/server/utils/gggExchange'
import type { GggExchangeLeagueStatus, SchedulerRunDiagnostic } from '~~/shared/types/poe'

export interface GggLeagueHourSummary {
  league: string
  hours: number
  firstHour: number | null
  lastHour: number | null
  bytes: number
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
  const pairBytes = Buffer.byteLength(JSON.stringify(pairs))
  await db
    .insert(gggExchangeHours)
    .values({ league, hour: hourMs, pairCount: pairs.length, pairBytes, pairs })
    .onConflictDoUpdate({
      target: [gggExchangeHours.league, gggExchangeHours.hour],
      set: { pairCount: pairs.length, pairBytes, pairs }
    })
}

export async function readGggLeagueSummaries(): Promise<GggLeagueHourSummary[]> {
  const { db, tables: { gggExchangeHours } } = await useDb()
  const rows = await db
    .select({
      league: gggExchangeHours.league,
      hours: count(),
      firstHour: min(gggExchangeHours.hour),
      lastHour: max(gggExchangeHours.hour),
      bytes: sum(gggExchangeHours.pairBytes)
    })
    .from(gggExchangeHours)
    .groupBy(gggExchangeHours.league)
  return rows.map(row => ({
    league: row.league,
    hours: Number(row.hours),
    firstHour: row.firstHour === null ? null : Number(row.firstHour),
    lastHour: row.lastHour === null ? null : Number(row.lastHour),
    bytes: Number(row.bytes ?? 0)
  }))
}

export interface GggLeagueStatusOptions {
  latestPublishedHourMs: number
  retentionDays: number
  /** Average time per loaded hour (request spacing + download), for the remaining time estimate. */
  msPerHour: number | null
  maxHoursPerRun: number
  pauseBetweenRunsMs: number
  /** Size of derived per league data (day rollups), added to `bytes` and scaled into the projection. */
  derivedBytes?: Map<string, number>
}

const HOUR_MS = 3_600_000

export async function readGggLeagueStatuses(options: GggLeagueStatusOptions): Promise<GggExchangeLeagueStatus[]> {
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
    const [sized] = await db
      .select({ hours: count(), bytes: sum(gggExchangeHours.pairBytes) })
      .from(gggExchangeHours)
      .where(and(eq(gggExchangeHours.league, summary.league), gt(gggExchangeHours.pairBytes, 0)))
    const sizedHours = Number(sized?.hours ?? 0)
    const derived = options.derivedBytes?.get(summary.league) ?? 0
    const derivedFactor = summary.bytes > 0 ? (summary.bytes + derived) / summary.bytes : 1
    const behindHours = summary.lastHour === null ? null : Math.max(0, Math.round((options.latestPublishedHourMs - summary.lastHour) / HOUR_MS))
    const expectedHours = summary.firstHour === null ? null : Math.max(summary.hours, Math.round((options.latestPublishedHourMs - summary.firstHour) / HOUR_MS) + 1)
    const missingHours = expectedHours === null ? 0 : Math.max(0, expectedHours - summary.hours)
    const state = summary.hours === 0 ? 'missing' : (behindHours ?? 0) > 1 ? 'loading' : 'complete'
    statuses.push({
      ...summary,
      state,
      expectedHours,
      estimatedRemainingMs: state === 'loading' && options.msPerHour !== null
        ? Math.round(missingHours * options.msPerHour + Math.floor(missingHours / options.maxHoursPerRun) * options.pauseBetweenRunsMs)
        : null,
      bytes: summary.bytes + derived,
      projectedBytes: sizedHours > 0 ? Math.round(Number(sized?.bytes ?? 0) / sizedHours * options.retentionDays * 24 * derivedFactor) : null,
      lastPairCount: latest ? Number(latest.pairCount) : null,
      behindHours
    })
  }
  return statuses.sort((a, b) => a.league.localeCompare(b.league))
}

/** Exchange item index per metadata id. */
export async function readGggItemIndexes(): Promise<Map<string, number>> {
  const { db, tables: { gggExchangeItems } } = await useDb()
  const rows = await db.select().from(gggExchangeItems)
  return new Map(rows.map(row => [row.metadataId, Number(row.idx)]))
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
