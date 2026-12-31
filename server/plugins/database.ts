import { closeDb } from '~~/server/utils/db'
import { onShutdown } from '~~/server/utils/shutdown'

export default defineNitroPlugin((nitroApp) => {
  onShutdown(nitroApp, 'database', closeDb)
})
