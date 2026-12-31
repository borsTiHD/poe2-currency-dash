import { resolveSchedulerRetryLimits } from '~~/server/utils/limits'
import { serverLog } from '~~/server/utils/serverLog'
import { onShutdown, waitForTask } from '~~/server/utils/shutdown'

export const TASK_STARTUP_DELAY_MS = 5000

export interface IntervalSchedulerOptions {
  task: string
  intervalMinutes: number
  /** Logged with the error of a failed run; the next run takes place anyway. */
  errorMessage: string
}

export interface IntervalScheduler {
  /** Runs other work of the same kind as soon as no run is active. */
  enqueue: (execute: () => Promise<unknown>) => Promise<unknown>
}

/**
 * Runs a task shortly after the start (payload `startup`), then on every interval boundary (`scheduledTime`), and polls
 * its retry queue in between (`retry`). All runs share one chain, so none runs next to another. When the server stops,
 * nothing new starts and the active run gets some time to finish.
 */
export function createIntervalScheduler(nitroApp: Parameters<typeof onShutdown>[0], { task, intervalMinutes, errorMessage }: IntervalSchedulerOptions): IntervalScheduler {
  const intervalMs = intervalMinutes * 60 * 1000
  let timer: ReturnType<typeof setTimeout> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let taskChain: Promise<unknown> = Promise.resolve()

  function enqueue(execute: () => Promise<unknown>): Promise<unknown> {
    taskChain = taskChain.then(async () => {
      if (stopped) return
      try {
        await execute()
      } catch (err) {
        serverLog.error(errorMessage, err)
      }
    })
    return taskChain
  }

  function enqueueTask(payload: Record<string, unknown>): Promise<unknown> {
    return enqueue(() => runTask(task, { payload }))
  }

  function scheduleNext() {
    if (stopped) return
    const now = Date.now()
    const next = Math.floor(now / intervalMs) * intervalMs + intervalMs
    timer = setTimeout(async () => {
      await enqueueTask({ scheduledTime: Date.now() })
      scheduleNext()
    }, Math.max(1000, next - now))
  }

  function scheduleRetry() {
    if (stopped) return
    retryTimer = setTimeout(async () => {
      await enqueueTask({ retry: true })
      scheduleRetry()
    }, resolveSchedulerRetryLimits().pollMs)
  }

  onShutdown(nitroApp, 'schedulers', () => {
    stopped = true
    clearTimeout(timer)
    clearTimeout(retryTimer)
    return waitForTask(taskChain)
  })

  timer = setTimeout(async () => {
    await enqueueTask({ startup: true })
    scheduleNext()
  }, TASK_STARTUP_DELAY_MS)
  scheduleRetry()

  return { enqueue }
}
