import { ensureAlertsConfigFile, resolveAlertsEnabled } from '~~/server/utils/alertConfig'
import { evaluateAlertsForSnapshot } from '~~/server/utils/alertEvaluator'
import { flushAlertDeliveries } from '~~/server/utils/alertNotifier'
import { onSnapshotStored } from '~~/server/utils/snapshotStore'
import { serverLog } from '~~/server/utils/serverLog'

export default defineNitroPlugin((nitroApp) => {
  if (!resolveAlertsEnabled()) return

  void ensureAlertsConfigFile().catch((err) => {
    serverLog.error('[alerts] failed to ensure alerts config file', err)
  })

  const unsubscribe = onSnapshotStored(snapshot => evaluateAlertsForSnapshot(snapshot))

  nitroApp.hooks.hook('close', async () => {
    unsubscribe()
    await flushAlertDeliveries()
  })
})
