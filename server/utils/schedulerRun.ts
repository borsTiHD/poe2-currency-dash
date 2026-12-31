import type { SchedulerRetryQueueItem, SchedulerRunDetails, SchedulerRunResult, SchedulerRunStatus } from '~~/shared/types/poe'
import { recordSchedulerRunSafely, summarizeSchedulerStatus } from '~~/server/utils/schedulerDiagnostics'
import {
  enqueueSchedulerRetry,
  pruneExpiredSchedulerRetries,
  removeSchedulerRetry,
  rescheduleSchedulerRetry
} from '~~/server/utils/schedulerRetryQueue'
import { serverLog } from '~~/server/utils/serverLog'

/** Result of one query of a run (a category or a tracked item); `error` is what the retry delay depends on. */
export interface QueryOutcome {
  result: SchedulerRunResult
  error?: unknown
}

/** End of the running interval: a failed query is not repeated beyond it, because the next run asks again anyway. */
export function resolveCycleDeadline(startedAt: number, intervalMinutes: number): number {
  const intervalMs = intervalMinutes * 60 * 1000
  return Math.floor(startedAt / intervalMs) * intervalMs + intervalMs
}

export interface TaskRetries {
  prune: (now: number) => Promise<void>
  clear: (league: string, queryKey: string) => Promise<void>
  /** Result for the diagnostics; a failed query goes into the retry queue until `expiresAt`. */
  settle: (outcome: QueryOutcome, expiresAt: number) => Promise<SchedulerRunResult>
  /** The same for a query from the retry queue. */
  settleRetry: (item: SchedulerRetryQueueItem, outcome: QueryOutcome) => Promise<SchedulerRunResult>
}

/** Retry queue of a task. Problems with the queue itself are only logged, so they never stop a run. */
export function useTaskRetries(task: string, logTag: string): TaskRetries {
  async function attempt<T>(failure: string, action: () => Promise<T>): Promise<T | null> {
    try {
      return await action()
    } catch (err) {
      serverLog.warn(`${logTag} failed to ${failure}`, err)
      return null
    }
  }

  async function clear(league: string, queryKey: string): Promise<void> {
    await attempt('clear retry queue entry', () => removeSchedulerRetry(task, league, queryKey))
  }

  return {
    async prune(now) {
      await attempt('prune expired retry queue entries', () => pruneExpiredSchedulerRetries(task, now))
    },
    clear,
    async settle({ result, error }, expiresAt) {
      const queryKey = result.type ?? result.profileId ?? ''
      if (result.ok) {
        await clear(result.league, queryKey)
        return result
      }
      const queued = await attempt('enqueue failed query for retry', () => enqueueSchedulerRetry({
        task,
        league: result.league,
        queryKey,
        error,
        errorMessage: result.error ?? 'Unknown error',
        expiresAt
      }))
      return { ...result, attempts: queued?.attempts, queued: queued?.queued ?? false, nextRetryAt: queued?.nextRetryAt ?? undefined }
    },
    async settleRetry(item, { result, error }) {
      if (result.ok) {
        await clear(item.league, item.queryKey)
        return { ...result, retried: true, attempts: item.attempts + 1, queued: false }
      }
      const rescheduled = await attempt('reschedule retry queue entry', () => rescheduleSchedulerRetry(item, error, result.error ?? 'Unknown error'))
      return {
        ...result,
        retried: true,
        attempts: rescheduled?.attempts ?? item.attempts + 1,
        queued: rescheduled?.queued ?? false,
        nextRetryAt: rescheduled?.nextRetryAt ?? undefined
      }
    }
  }
}

/** Records a run that queried something; its status follows from the results. */
export async function recordFinishedRun({ task, startedAt, intervalMinutes, details }: {
  task: string
  startedAt: number
  intervalMinutes: number
  details: Omit<SchedulerRunDetails, 'durationMs'>
}): Promise<{ finishedAt: number, durationMs: number, status: SchedulerRunStatus }> {
  const finishedAt = Date.now()
  const status = summarizeSchedulerStatus(details.results)
  await recordSchedulerRunSafely({ task, startedAt, finishedAt, status, intervalMinutes, details })
  return { finishedAt, durationMs: finishedAt - startedAt, status }
}

/** Records a run that ended with an error before it had results. */
export async function recordFailedRun(task: string, startedAt: number, err: unknown): Promise<void> {
  await recordSchedulerRunSafely({
    task,
    startedAt,
    status: 'error',
    details: { error: err instanceof Error ? err.message : String(err), results: [] }
  })
}
