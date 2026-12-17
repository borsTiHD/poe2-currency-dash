import { ensureTrackedItemsConfigFile, resolveTradeEnabled, resolveTradeItemIntervalMinutes } from '~~/server/utils/tradeConfig'

const TASK_NAME = 'snapshot:trade-items'

export default defineNitroPlugin((nitroApp) => {
  if (!resolveTradeEnabled()) return

  void ensureTrackedItemsConfigFile().catch((err) => {
    console.error('[trade] failed to ensure tracked items config file', err)
  })

  const minutes = resolveTradeItemIntervalMinutes()
  const intervalMs = minutes * 60 * 1000
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false

  async function execute() {
    try {
      await runTask(TASK_NAME, { payload: { scheduledTime: Date.now() } })
    } catch (err) {
      console.error('[trade] scheduled tracked items task failed', err)
    }
  }

  function scheduleNext() {
    if (stopped) return
    const now = Date.now()
    const next = Math.floor(now / intervalMs) * intervalMs + intervalMs
    timer = setTimeout(async () => {
      if (stopped) return
      await execute()
      scheduleNext()
    }, Math.max(1000, next - now))
  }

  timer = setTimeout(async () => {
    if (stopped) return
    await execute()
    scheduleNext()
  }, 5000)

  nitroApp.hooks.hook('close', () => {
    stopped = true
    if (timer) clearTimeout(timer)
    timer = null
  })

  console.info(`[trade] tracked items task scheduled every ${minutes} min`)
})
