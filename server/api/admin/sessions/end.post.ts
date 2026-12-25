import { readAdminBody } from '~~/server/utils/adminRequest'
import { startNewSessionGeneration } from '~~/server/utils/adminSessionGeneration'
import { serverLog } from '~~/server/utils/serverLog'

/** Ends all admin sessions including the one of this request, so everyone's group is checked again. */
export default defineEventHandler(async (event) => {
  await readAdminBody(event)
  await startNewSessionGeneration()
  serverLog.info('[admin] all admin sessions ended')
  return { ok: true }
})
