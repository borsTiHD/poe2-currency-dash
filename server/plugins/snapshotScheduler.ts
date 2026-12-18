import { resolveSchedulerRetryLimits } from '~~/server/utils/limits'
import { resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'
import { serverLog } from '~~/server/utils/serverLog'

const TASK_NAME = 'snapshot:exchange'
const STARTUP_DELAY_MS = 5000

export default defineNitroPlugin((nitroApp) => {
  const minutes = resolveSnapshotIntervalMinutes()
  const intervalMs = minutes * 60 * 1000
  let timer: ReturnType<typeof setTimeout> | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  let taskChain: Promise<unknown> = Promise.resolve()

  function enqueueTask(payload: Record<string, unknown>): Promise<unknown> {
    const run = taskChain.then(async () => {
      try {
        await runTask(TASK_NAME, { payload })
      } catch (err) {
        serverLog.error('[snapshot] scheduled task failed', err)
      }
    })
    taskChain = run.then(() => undefined, () => undefined)
    return run
  }

  function scheduleNext() {
    if (stopped) return
    const now = Date.now()
    const next = Math.floor(now / intervalMs) * intervalMs + intervalMs
    timer = setTimeout(async () => {
      if (stopped) return
      await enqueueTask({ scheduledTime: Date.now() })
      scheduleNext()
    }, Math.max(1000, next - now))
  }

  function scheduleRetry() {
    if (stopped) return
    retryTimer = setTimeout(async () => {
      if (stopped) return
      await enqueueTask({ retry: true })
      scheduleRetry()
    }, resolveSchedulerRetryLimits().pollMs)
  }

  nitroApp.hooks.hook('close', () => {
    stopped = true
    if (timer) clearTimeout(timer)
    if (retryTimer) clearTimeout(retryTimer)
    timer = null
    retryTimer = null
  })

  timer = setTimeout(async () => {
    if (stopped) return
    await enqueueTask({ startup: true })
    scheduleNext()
  }, STARTUP_DELAY_MS)
  scheduleRetry()
  serverLog.info(`[snapshot] exchange snapshot task scheduled every ${minutes} min`)
})
