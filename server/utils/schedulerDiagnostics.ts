import type {
  SchedulerDiagnosticsResponse,
  SchedulerRunDetails,
  SchedulerRunDiagnostic,
  SchedulerRunResult,
  SchedulerRunStatus
} from '~~/shared/types/poe'
import { useDb } from '~~/server/utils/db'
import { schedulerDiagnostics } from '~~/server/database/schema'
import { listSchedulerRetries } from '~~/server/utils/schedulerRetryQueue'

export const EXCHANGE_SNAPSHOT_TASK = 'snapshot:exchange'
export const TRADE_SNAPSHOT_TASK = 'snapshot:trade-items'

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

export async function recordSchedulerRun(input: SchedulerRunInput): Promise<void> {
  const finishedAt = input.finishedAt ?? Date.now()
  const details: SchedulerRunDetails = {
    ...input.details,
    durationMs: Math.max(0, input.details.durationMs ?? finishedAt - input.startedAt)
  }
  const status = input.status ?? summarizeSchedulerStatus(details.results)
  await useDb()
    .insert(schedulerDiagnostics)
    .values({ task: input.task, startedAt: input.startedAt, finishedAt, status, details })
    .onConflictDoUpdate({
      target: schedulerDiagnostics.task,
      set: { startedAt: input.startedAt, finishedAt, status, details }
    })
}

export async function recordSchedulerRunSafely(input: SchedulerRunInput): Promise<void> {
  try {
    await recordSchedulerRun(input)
  } catch (err) {
    console.error(`[diagnostics] failed to record scheduler run for ${input.task}`, err)
  }
}

export async function readSchedulerDiagnostics(): Promise<SchedulerDiagnosticsResponse> {
  const rows = await useDb().select().from(schedulerDiagnostics)
  const byTask = new Map(rows.map(row => [row.task, toDiagnostic(row)]))
  const [exchangeQueue, tradeQueue] = await Promise.all([
    listSchedulerRetries(EXCHANGE_SNAPSHOT_TASK),
    listSchedulerRetries(TRADE_SNAPSHOT_TASK)
  ])
  return {
    exchange: byTask.get(EXCHANGE_SNAPSHOT_TASK) ?? null,
    trade: byTask.get(TRADE_SNAPSHOT_TASK) ?? null,
    retryQueue: {
      exchange: exchangeQueue,
      trade: tradeQueue
    }
  }
}

type DiagnosticRow = typeof schedulerDiagnostics.$inferSelect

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
