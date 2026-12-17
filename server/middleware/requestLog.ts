import { isServerLogEnabled, serverLog } from '~~/server/utils/serverLog'

export default defineEventHandler((event) => {
  if (!isServerLogEnabled('debug')) return
  const path = event.path || event.node.req.url || ''
  if (!path.startsWith('/api/')) return
  const startedAt = Date.now()
  event.node.res.once('finish', () => {
    serverLog.debug(`[request] ${event.method} ${path} -> ${event.node.res.statusCode} in ${Date.now() - startedAt}ms`)
  })
})
