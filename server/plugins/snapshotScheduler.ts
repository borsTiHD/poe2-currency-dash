import { createIntervalScheduler } from '~~/server/utils/intervalScheduler'
import { EXCHANGE_SNAPSHOT_TASK } from '~~/server/utils/schedulerDiagnostics'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'

export default defineNitroPlugin((nitroApp) => {
  const intervalMinutes = resolveSnapshotIntervalMinutes()
  createIntervalScheduler(nitroApp, { task: EXCHANGE_SNAPSHOT_TASK, intervalMinutes, errorMessage: '[snapshot] scheduled task failed' })
  serverLog.info(`[snapshot] exchange snapshot task scheduled every ${intervalMinutes} min`)
})
