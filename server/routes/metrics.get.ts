import { collectMetrics } from '~~/server/utils/metricsCollect'
import { isMetricsRequestAuthorized, resolveMetricsEnabled } from '~~/server/utils/metricsConfig'

export default defineEventHandler(async (event) => {
  if (!resolveMetricsEnabled()) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  }
  if (!isMetricsRequestAuthorized(getRequestHeader(event, 'authorization'))) {
    setResponseHeader(event, 'WWW-Authenticate', 'Bearer')
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  setResponseHeader(event, 'Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return await collectMetrics()
})
