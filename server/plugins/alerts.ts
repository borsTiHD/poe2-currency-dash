import { ensureAlertsConfigFile, resolveAlertsEnabled } from '~~/server/utils/alertConfig'
import { evaluateAlertsForSnapshot, evaluateGggAlerts } from '~~/server/utils/alertEvaluator'
import { flushAlertDeliveries } from '~~/server/utils/alertNotifier'
import { onGggHoursStored } from '~~/server/utils/gggExchangeTask'
import { onSnapshotStored } from '~~/server/utils/snapshotStore'
import { serverLog } from '~~/server/utils/serverLog'
import { onShutdown } from '~~/server/utils/shutdown'

export default defineNitroPlugin((nitroApp) => {
  if (!resolveAlertsEnabled()) return

  void ensureAlertsConfigFile().catch((err) => {
    serverLog.error('[alerts] failed to ensure alerts config file', err)
  })

  const unsubscribeSnapshots = onSnapshotStored(snapshot => evaluateAlertsForSnapshot(snapshot))
  const unsubscribeGgg = onGggHoursStored(event => evaluateGggAlerts(event))

  onShutdown(nitroApp, 'alerts', async () => {
    unsubscribeSnapshots()
    unsubscribeGgg()
    await flushAlertDeliveries()
  })
})
