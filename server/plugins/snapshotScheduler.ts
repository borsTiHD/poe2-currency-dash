import { resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'

const TASK_NAME = 'snapshot:exchange'

export default defineNitroPlugin((nitroApp) => {
  const minutes = resolveSnapshotIntervalMinutes()
  const intervalMs = minutes * 60 * 1000
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false

  function scheduleNext() {
    if (stopped) return
    const now = Date.now()
    const next = Math.floor(now / intervalMs) * intervalMs + intervalMs
    timer = setTimeout(async () => {
      try {
        await runTask(TASK_NAME, { payload: { scheduledTime: Date.now() } })
      } catch (err) {
        console.error('[snapshot] scheduled task failed', err)
      }
      scheduleNext()
    }, Math.max(1000, next - now))
  }

  nitroApp.hooks.hook('close', () => {
    stopped = true
    if (timer) clearTimeout(timer)
    timer = null
  })

  scheduleNext()
  console.info(`[snapshot] exchange snapshot task scheduled every ${minutes} min`)
})
