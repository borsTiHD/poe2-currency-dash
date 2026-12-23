import { isServerLogEnabled, serverLog } from '~~/server/utils/serverLog'

export default defineEventHandler((event) => {
  if (!isServerLogEnabled('debug')) return
  const url = event.path || event.node.req.url || ''
  if (!url.startsWith('/api/')) return
  // The login callback carries the authorization code in its query.
  const path = url.startsWith('/api/auth/') ? url.replace(/\?.*$/, '') : url
  const startedAt = Date.now()
  event.node.res.once('finish', () => {
    serverLog.debug(`[request] ${event.method} ${path} -> ${event.node.res.statusCode} in ${Date.now() - startedAt}ms`)
  })
})
