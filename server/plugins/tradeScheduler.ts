import { resolveSchedulerRetryLimits } from '~~/server/utils/limits'
import { ensureTrackedItemsConfigFile, resolveTradeEnabled, resolveTradeItemIntervalMinutes } from '~~/server/utils/tradeConfig'
import { serverLog } from '~~/server/utils/serverLog'
import { onShutdown, waitForTask } from '~~/server/utils/shutdown'
import { runTrackedItemRefresh, setTrackedItemRefreshQueue } from '~~/server/utils/tradeItemRefresh'

const TASK_NAME = 'snapshot:trade-items'
const STARTUP_DELAY_MS = 5000

export default defineNitroPlugin((nitroApp) => {
  if (!resolveTradeEnabled()) return

  void ensureTrackedItemsConfigFile().catch((err) => {
    serverLog.error('[trade] failed to ensure tracked items config file', err)
  })

  const minutes = resolveTradeItemIntervalMinutes()
  const intervalMs = minutes * 60 * 1000
  let timer: ReturnType<typeof setTimeout> | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  let taskChain: Promise<unknown> = Promise.resolve()

  function enqueue(execute: () => Promise<unknown>): Promise<unknown> {
    const run = taskChain.then(async () => {
      if (stopped) return
      try {
        await execute()
      } catch (err) {
        serverLog.error('[trade] scheduled tracked items task failed', err)
      }
    })
    taskChain = run.then(() => undefined, () => undefined)
    return run
  }

  function enqueueTask(payload: Record<string, unknown>): Promise<unknown> {
    return enqueue(() => runTask(TASK_NAME, { payload }))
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

  timer = setTimeout(async () => {
    if (stopped) return
    await enqueueTask({ startup: true })
    scheduleNext()
  }, STARTUP_DELAY_MS)
  scheduleRetry()
  setTrackedItemRefreshQueue(() => {
    void enqueue(() => runTrackedItemRefresh(profileIds => runTask(TASK_NAME, { payload: { profileIds } })))
  })

  onShutdown(nitroApp, 'schedulers', () => {
    stopped = true
    setTrackedItemRefreshQueue(null)
    if (timer) clearTimeout(timer)
    if (retryTimer) clearTimeout(retryTimer)
    timer = null
    retryTimer = null
    return waitForTask(taskChain)
  })

  serverLog.info(`[trade] tracked items task scheduled every ${minutes} min`)
})
