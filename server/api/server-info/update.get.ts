import type { UpdateStatusResponse } from '~~/shared/types/poe'
import { assertServerInfoAccess } from '~~/server/utils/serverInfoConfig'
import { readUpdateStatus } from '~~/server/utils/updateCheck'

/** Separate from `/api/server-info`, so the page never waits for GitHub. */
export default defineEventHandler(async (event): Promise<UpdateStatusResponse> => {
  await assertServerInfoAccess(event)
  setResponseHeader(event, 'cache-control', 'no-store')
  return readUpdateStatus()
})
