import type { RateLimitStatusResponse } from '~~/shared/types/poe'
import { assertServerInfoAccess } from '~~/server/utils/serverInfoConfig'
import { readRateLimitStatus } from '~~/server/utils/rateLimitStatus'

export default defineEventHandler(async (event): Promise<RateLimitStatusResponse> => {
  await assertServerInfoAccess(event)
  setResponseHeader(event, 'cache-control', 'no-store')
  return readRateLimitStatus()
})
