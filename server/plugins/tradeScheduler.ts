import { createIntervalScheduler } from '~~/server/utils/intervalScheduler'
import { TRADE_SNAPSHOT_TASK } from '~~/server/utils/schedulerDiagnostics'
import { serverLog } from '~~/server/utils/serverLog'
import { onShutdown } from '~~/server/utils/shutdown'
import { ensureTrackedItemsConfigFile, resolveTradeEnabled, resolveTradeItemIntervalMinutes } from '~~/server/utils/tradeConfig'
import { runTrackedItemRefresh, setTrackedItemRefreshQueue } from '~~/server/utils/tradeItemRefresh'

export default defineNitroPlugin((nitroApp) => {
  if (!resolveTradeEnabled()) return

  void ensureTrackedItemsConfigFile().catch((err) => {
    serverLog.error('[trade] failed to ensure tracked items config file', err)
  })

  const intervalMinutes = resolveTradeItemIntervalMinutes()
  const { enqueue } = createIntervalScheduler(nitroApp, { task: TRADE_SNAPSHOT_TASK, intervalMinutes, errorMessage: '[trade] scheduled tracked items task failed' })
  setTrackedItemRefreshQueue(() => {
    void enqueue(() => runTrackedItemRefresh(profileIds => runTask(TRADE_SNAPSHOT_TASK, { payload: { profileIds } })))
  })
  onShutdown(nitroApp, 'schedulers', () => setTrackedItemRefreshQueue(null))

  serverLog.info(`[trade] tracked items task scheduled every ${intervalMinutes} min`)
})
