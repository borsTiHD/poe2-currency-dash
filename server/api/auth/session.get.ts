import type { AdminSessionResponse } from '~~/shared/types/poe'
import { readAdminSessionInfo } from '~~/server/utils/adminSession'

export default defineEventHandler(async (event): Promise<AdminSessionResponse> => {
  setResponseHeader(event, 'cache-control', 'no-store')
  return await readAdminSessionInfo(event)
})
