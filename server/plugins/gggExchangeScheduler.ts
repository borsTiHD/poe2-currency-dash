import { GGG_EXCHANGE_TASK, resolveGggExchangeEnabled } from '~~/server/utils/gggExchange'
import { gggExchangeDelayAfter, setGggNextRunAt, type GggExchangeTaskResult } from '~~/server/utils/gggExchangeTask'
import { resolveGggExchangeLimits } from '~~/server/utils/limits'
import { serverLog } from '~~/server/utils/serverLog'
import { onShutdown, waitForTask } from '~~/server/utils/shutdown'

const STARTUP_DELAY_MS = 20_000
export default defineNitroPlugin((nitroApp) => {
  if (!resolveGggExchangeEnabled()) return
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  let running: Promise<unknown> = Promise.resolve()

  async function run(): Promise<GggExchangeTaskResult | null> {
    try {
      const { result } = await runTask(GGG_EXCHANGE_TASK, { payload: {} })
      return (result ?? null) as GggExchangeTaskResult | null
    } catch (err) {
      serverLog.error('[ggg-exchange] scheduled task failed', err)
      return { status: 'error', behind: true, fetchedHours: 0 }
    }
  }

  function schedule(delayMs: number) {
    if (stopped) return
    setGggNextRunAt(Date.now() + delayMs)
    timer = setTimeout(async () => {
      if (stopped) return
      setGggNextRunAt(null)
      const current = run()
      running = current
      const result = await current
      schedule(gggExchangeDelayAfter(result, Date.now(), resolveGggExchangeLimits().availabilityDelayMs))
    }, delayMs)
  }

  onShutdown(nitroApp, 'schedulers', () => {
    stopped = true
    setGggNextRunAt(null)
    if (timer) clearTimeout(timer)
    timer = null
    return waitForTask(running)
  })

  schedule(STARTUP_DELAY_MS)
  serverLog.info('[ggg-exchange] GGG Currency Exchange task scheduled hourly')
})
