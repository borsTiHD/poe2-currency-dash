import type { RateLimitStatusResponse } from '~~/shared/types/poe'
import { resolveServerInfoEnabled } from '~~/server/utils/serverInfoConfig'
import { readRateLimitStatus } from '~~/server/utils/rateLimitStatus'

export default defineEventHandler((event): RateLimitStatusResponse => {
  if (!resolveServerInfoEnabled()) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  }
  setResponseHeader(event, 'cache-control', 'no-store')
  return readRateLimitStatus()
})
