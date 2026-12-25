import { readAdminBody } from '~~/server/utils/adminRequest'
import { startNewSessionGeneration } from '~~/server/utils/authSessionGeneration'
import { serverLog } from '~~/server/utils/serverLog'

/** Ends all sessions including the one of this request, so everyone's group is checked again. */
export default defineEventHandler(async (event) => {
  await readAdminBody(event)
  await startNewSessionGeneration()
  serverLog.info('[admin] all sessions ended')
  return { ok: true }
})
