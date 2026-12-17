import { and, asc, desc, eq, notInArray } from 'drizzle-orm'
import type {
  SchedulerDiagnosticsResponse,
  SchedulerRunDetails,
  SchedulerRunDiagnostic,
  SchedulerRunResult,
  SchedulerRunStatus,
  SchedulerTimelineEntry,
  SchedulerTimelineItem
} from '~~/shared/types/poe'
import { useDb, type DatabaseTables } from '~~/server/utils/db'
import { listSchedulerRetries } from '~~/server/utils/schedulerRetryQueue'
import { serverLog } from '~~/server/utils/serverLog'

export const EXCHANGE_SNAPSHOT_TASK = 'snapshot:exchange'
export const TRADE_SNAPSHOT_TASK = 'snapshot:trade-items'
export const TIMELINE_HISTORY_LIMIT = 24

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

async function recordSchedulerTimeline(task: string, runAt: number, results: SchedulerRunResult[]): Promise<void> {
  const rows: Array<DatabaseTables['schedulerTimeline']['$inferInsert']> = []
  for (const result of results) {
    const queryKey = result.type ?? result.profileId
    if (!result.league || !queryKey) continue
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
  const keys = new Map<string, { league: string, queryKey: string }>()
  for (const row of rows) {
    keys.set(`${row.league}\0${row.queryKey}`, { league: row.league, queryKey: row.queryKey })
  }
  for (const key of keys.values()) {
    const keep = await db
      .select({ id: schedulerTimeline.id })
      .from(schedulerTimeline)
      .where(and(
        eq(schedulerTimeline.task, task),
        eq(schedulerTimeline.league, key.league),
        eq(schedulerTimeline.queryKey, key.queryKey)
      ))
      .orderBy(desc(schedulerTimeline.runAt), desc(schedulerTimeline.id))
      .limit(TIMELINE_HISTORY_LIMIT)
    const keepIds = keep.map(row => row.id)
    if (!keepIds.length) continue
    await db
      .delete(schedulerTimeline)
      .where(and(
        eq(schedulerTimeline.task, task),
        eq(schedulerTimeline.league, key.league),
        eq(schedulerTimeline.queryKey, key.queryKey),
        notInArray(schedulerTimeline.id, keepIds)
      ))
  }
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
    await recordSchedulerTimeline(input.task, finishedAt, details.results)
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

function buildTimeline(task: string, rows: Array<DatabaseTables['schedulerTimeline']['$inferSelect']>): SchedulerTimelineItem[] {
  const byKey = new Map<string, SchedulerTimelineItem>()
  for (const row of rows) {
    if (row.task !== task) continue
    const key = `${row.league}\0${row.queryKey}`
    let item = byKey.get(key)
    if (!item) {
      item = { league: row.league, queryKey: row.queryKey, entries: [] }
      byKey.set(key, item)
    }
    const entry: SchedulerTimelineEntry = { runAt: Number(row.runAt), ok: row.ok }
    if (row.durationMs !== null && row.durationMs !== undefined) entry.durationMs = Number(row.durationMs)
    if (row.points !== null && row.points !== undefined) entry.points = Number(row.points)
    if (row.attempts !== null && row.attempts !== undefined) entry.attempts = Number(row.attempts)
    if (row.retried !== null && row.retried !== undefined) entry.retried = row.retried
    if (row.queued !== null && row.queued !== undefined) entry.queued = row.queued
    if (row.error !== null && row.error !== undefined) entry.error = row.error
    item.entries.push(entry)
  }
  return Array.from(byKey.values()).sort((a, b) => (
    a.queryKey.localeCompare(b.queryKey) || a.league.localeCompare(b.league)
  ))
}

function timelineFromLatestRun(run: SchedulerRunDiagnostic | null): SchedulerTimelineItem[] {
  if (!run?.results.length) return []
  const byKey = new Map<string, SchedulerTimelineItem>()
  for (const result of run.results) {
    const queryKey = result.type ?? result.profileId
    if (!queryKey || !result.league) continue
    const key = `${result.league}\0${queryKey}`
    let item = byKey.get(key)
    if (!item) {
      item = { league: result.league, queryKey, entries: [] }
      byKey.set(key, item)
    }
    item.entries.push(timelineEntryFromResult(run.finishedAt, result))
  }
  return Array.from(byKey.values()).sort((a, b) => (
    a.queryKey.localeCompare(b.queryKey) || a.league.localeCompare(b.league)
  ))
}

export async function readSchedulerDiagnostics(): Promise<SchedulerDiagnosticsResponse> {
  const { db, tables: { schedulerDiagnostics, schedulerTimeline } } = await useDb()
  const [diagnosticRows, timelineRows, exchangeQueue, tradeQueue] = await Promise.all([
    db.select().from(schedulerDiagnostics),
    db.select().from(schedulerTimeline).orderBy(asc(schedulerTimeline.runAt), asc(schedulerTimeline.id)),
    listSchedulerRetries(EXCHANGE_SNAPSHOT_TASK),
    listSchedulerRetries(TRADE_SNAPSHOT_TASK)
  ])
  const byTask = new Map(diagnosticRows.map(row => [row.task, toDiagnostic(row)]))
  const exchange = byTask.get(EXCHANGE_SNAPSHOT_TASK) ?? null
  const trade = byTask.get(TRADE_SNAPSHOT_TASK) ?? null

  let exchangeTimeline = buildTimeline(EXCHANGE_SNAPSHOT_TASK, timelineRows)
  let tradeTimeline = buildTimeline(TRADE_SNAPSHOT_TASK, timelineRows)
  if (!exchangeTimeline.length) exchangeTimeline = timelineFromLatestRun(exchange)
  if (!tradeTimeline.length) tradeTimeline = timelineFromLatestRun(trade)

  return {
    exchange,
    trade,
    retryQueue: {
      exchange: exchangeQueue,
      trade: tradeQueue
    },
    timeline: {
      exchange: exchangeTimeline,
      trade: tradeTimeline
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
