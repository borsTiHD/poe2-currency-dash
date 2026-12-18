import { and, asc, eq, gte, lt } from 'drizzle-orm'
import type {
  SchedulerDiagnosticsResponse,
  SchedulerRunDetails,
  SchedulerRunDiagnostic,
  SchedulerRunResult,
  SchedulerRunStatus,
  SchedulerTimelineBucket,
  SchedulerTimelineBucketStatus,
  SchedulerTimelineEntry,
  SchedulerTimelineItem
} from '~~/shared/types/poe'
import { snapshotBucket, snapshotBucketMs } from '~~/shared/types/constants'
import { useDb, type DatabaseTables } from '~~/server/utils/db'
import { listSchedulerRetries } from '~~/server/utils/schedulerRetryQueue'
import { serverLog } from '~~/server/utils/serverLog'

export const EXCHANGE_SNAPSHOT_TASK = 'snapshot:exchange'
export const TRADE_SNAPSHOT_TASK = 'snapshot:trade-items'
export const TIMELINE_INTERVAL_COUNT = 24

export function timelineWindowStart(now: number, intervalMinutes: number): number {
  const intervalMs = snapshotBucketMs(intervalMinutes)
  return snapshotBucket(now, intervalMs) - (TIMELINE_INTERVAL_COUNT - 1) * intervalMs
}

export function summarizeSchedulerStatus(results: Array<Pick<SchedulerRunResult, 'ok'>>): SchedulerRunStatus {
  if (!results.length) return 'skipped'
  const okCount = results.filter(result => result.ok).length
  if (okCount === results.length) return 'success'
  if (okCount === 0) return 'error'
  return 'partial'
}

type SchedulerRunDetailsInput = Omit<SchedulerRunDetails, 'durationMs'> & { durationMs?: number }

interface SchedulerRunInput {
  task: string
  startedAt: number
  finishedAt?: number
  status?: SchedulerRunStatus
  intervalMinutes?: number
  details: SchedulerRunDetailsInput
}

function timelineEntryFromResult(runAt: number, result: SchedulerRunResult): SchedulerTimelineEntry {
  const entry: SchedulerTimelineEntry = { runAt, ok: result.ok }
  if (result.durationMs !== undefined) entry.durationMs = result.durationMs
  if (result.points !== undefined) entry.points = result.points
  if (result.attempts !== undefined) entry.attempts = result.attempts
  if (result.retried !== undefined) entry.retried = result.retried
  if (result.queued !== undefined) entry.queued = result.queued
  if (result.error !== undefined) entry.error = result.error
  return entry
}

async function recordSchedulerTimeline(task: string, runAt: number, results: SchedulerRunResult[], intervalMinutes?: number): Promise<void> {
  const rows: Array<DatabaseTables['schedulerTimeline']['$inferInsert']> = []
  for (const result of results) {
    const queryKey = result.type ?? result.profileId
    if (!result.league || !queryKey || result.fresh) continue
    rows.push({
      task,
      runAt,
      league: result.league,
      queryKey,
      ok: result.ok,
      durationMs: result.durationMs,
      points: result.points,
      attempts: result.attempts,
      retried: result.retried,
      queued: result.queued,
      error: result.error
    })
  }
  if (!rows.length) return

  const { db, tables: { schedulerTimeline } } = await useDb()
  await db.insert(schedulerTimeline).values(rows)
  if (intervalMinutes === undefined) return
  await db
    .delete(schedulerTimeline)
    .where(and(
      eq(schedulerTimeline.task, task),
      lt(schedulerTimeline.runAt, timelineWindowStart(runAt, intervalMinutes))
    ))
}

export async function recordSchedulerRun(input: SchedulerRunInput): Promise<void> {
  const finishedAt = input.finishedAt ?? Date.now()
  const details: SchedulerRunDetails = {
    ...input.details,
    durationMs: Math.max(0, input.details.durationMs ?? finishedAt - input.startedAt)
  }
  const status = input.status ?? summarizeSchedulerStatus(details.results)
  const { db, tables: { schedulerDiagnostics } } = await useDb()
  await db
    .insert(schedulerDiagnostics)
    .values({ task: input.task, startedAt: input.startedAt, finishedAt, status, details })
    .onConflictDoUpdate({
      target: schedulerDiagnostics.task,
      set: { startedAt: input.startedAt, finishedAt, status, details }
    })
  try {
    await recordSchedulerTimeline(input.task, finishedAt, details.results, input.intervalMinutes)
  } catch (err) {
    serverLog.warn('[diagnostics] failed to record scheduler timeline history', err)
  }
}

export async function recordSchedulerRunSafely(input: SchedulerRunInput): Promise<void> {
  try {
    await recordSchedulerRun(input)
  } catch (err) {
    serverLog.error(`[diagnostics] failed to record scheduler run for ${input.task}`, err)
  }
}

type TimelineRow = DatabaseTables['schedulerTimeline']['$inferSelect']

function timelineEntryFromRow(row: TimelineRow): SchedulerTimelineEntry {
  const entry: SchedulerTimelineEntry = { runAt: Number(row.runAt), ok: row.ok }
  if (row.durationMs !== null && row.durationMs !== undefined) entry.durationMs = Number(row.durationMs)
  if (row.points !== null && row.points !== undefined) entry.points = Number(row.points)
  if (row.attempts !== null && row.attempts !== undefined) entry.attempts = Number(row.attempts)
  if (row.retried !== null && row.retried !== undefined) entry.retried = row.retried
  if (row.queued !== null && row.queued !== undefined) entry.queued = row.queued
  if (row.error !== null && row.error !== undefined) entry.error = row.error
  return entry
}

export function timelineBucketStatus(attempts: SchedulerTimelineEntry[], end: number, now: number): SchedulerTimelineBucketStatus {
  if (!attempts.length) return 'empty'
  if (attempts.some(attempt => attempt.ok)) return 'success'
  const last = attempts.reduce((latest, attempt) => (attempt.runAt >= latest.runAt ? attempt : latest))
  return last.queued && end > now ? 'pending' : 'failed'
}

interface TimelineSource {
  league: string
  queryKey: string
  entry: SchedulerTimelineEntry
}

export function buildTimeline(sources: TimelineSource[], now: number, intervalMinutes: number): SchedulerTimelineItem[] {
  const intervalMs = snapshotBucketMs(intervalMinutes)
  const firstStart = timelineWindowStart(now, intervalMinutes)
  const byKey = new Map<string, { league: string, queryKey: string, buckets: SchedulerTimelineBucket[] }>()
  for (const source of sources) {
    const index = Math.floor((source.entry.runAt - firstStart) / intervalMs)
    if (index < 0 || index >= TIMELINE_INTERVAL_COUNT) continue
    const key = `${source.league}\0${source.queryKey}`
    let item = byKey.get(key)
    if (!item) {
      item = {
        league: source.league,
        queryKey: source.queryKey,
        buckets: Array.from({ length: TIMELINE_INTERVAL_COUNT }, (_, bucketIndex) => {
          const start = firstStart + bucketIndex * intervalMs
          return { start, end: start + intervalMs, status: 'empty' as const, attempts: [] }
        })
      }
      byKey.set(key, item)
    }
    item.buckets[index]!.attempts.push(source.entry)
  }
  const items = Array.from(byKey.values())
  for (const item of items) {
    for (const bucket of item.buckets) {
      bucket.attempts.sort((a, b) => a.runAt - b.runAt)
      bucket.status = timelineBucketStatus(bucket.attempts, bucket.end, now)
    }
  }
  return items.sort((a, b) => (
    a.queryKey.localeCompare(b.queryKey) || a.league.localeCompare(b.league)
  ))
}

function timelineSourcesFromLatestRun(run: SchedulerRunDiagnostic | null): TimelineSource[] {
  if (!run?.results.length) return []
  const sources: TimelineSource[] = []
  for (const result of run.results) {
    const queryKey = result.type ?? result.profileId
    if (!queryKey || !result.league || result.fresh) continue
    sources.push({ league: result.league, queryKey, entry: timelineEntryFromResult(run.finishedAt, result) })
  }
  return sources
}

async function readTimelineSources(task: string, since: number): Promise<TimelineSource[]> {
  const { db, tables: { schedulerTimeline } } = await useDb()
  const rows = await db
    .select()
    .from(schedulerTimeline)
    .where(and(eq(schedulerTimeline.task, task), gte(schedulerTimeline.runAt, since)))
    .orderBy(asc(schedulerTimeline.runAt), asc(schedulerTimeline.id))
  return rows.map(row => ({ league: row.league, queryKey: row.queryKey, entry: timelineEntryFromRow(row) }))
}

export interface ReadSchedulerDiagnosticsOptions {
  intervalMinutes: {
    exchange: number
    trade: number
  }
  now?: number
}

export async function readSchedulerDiagnostics(options: ReadSchedulerDiagnosticsOptions): Promise<SchedulerDiagnosticsResponse> {
  const now = options.now ?? Date.now()
  const { db, tables: { schedulerDiagnostics } } = await useDb()
  const [diagnosticRows, exchangeSources, tradeSources, exchangeQueue, tradeQueue] = await Promise.all([
    db.select().from(schedulerDiagnostics),
    readTimelineSources(EXCHANGE_SNAPSHOT_TASK, timelineWindowStart(now, options.intervalMinutes.exchange)),
    readTimelineSources(TRADE_SNAPSHOT_TASK, timelineWindowStart(now, options.intervalMinutes.trade)),
    listSchedulerRetries(EXCHANGE_SNAPSHOT_TASK),
    listSchedulerRetries(TRADE_SNAPSHOT_TASK)
  ])
  const byTask = new Map(diagnosticRows.map(row => [row.task, toDiagnostic(row)]))
  const exchange = byTask.get(EXCHANGE_SNAPSHOT_TASK) ?? null
  const trade = byTask.get(TRADE_SNAPSHOT_TASK) ?? null

  return {
    exchange,
    trade,
    retryQueue: {
      exchange: exchangeQueue,
      trade: tradeQueue
    },
    timeline: {
      exchange: buildTimeline(exchangeSources.length ? exchangeSources : timelineSourcesFromLatestRun(exchange), now, options.intervalMinutes.exchange),
      trade: buildTimeline(tradeSources.length ? tradeSources : timelineSourcesFromLatestRun(trade), now, options.intervalMinutes.trade)
    }
  }
}

type DiagnosticRow = DatabaseTables['schedulerDiagnostics']['$inferSelect']

function toDiagnostic(row: DiagnosticRow): SchedulerRunDiagnostic {
  const details = row.details && typeof row.details === 'object'
    ? row.details
    : { durationMs: 0, results: [] }
  return {
    task: row.task,
    startedAt: Number(row.startedAt),
    finishedAt: Number(row.finishedAt),
    status: row.status,
    ...details,
    results: Array.isArray(details.results) ? details.results : []
  }
}
