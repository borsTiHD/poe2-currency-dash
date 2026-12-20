import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { incCounter } from '~~/server/utils/metrics'

export default defineEventHandler((event) => {
  const path = event.path || event.node.req.url || ''
  if (event.method !== 'GET' || !path.startsWith('/api/exchange')) return
  if (path.length > '/api/exchange'.length && path['/api/exchange'.length] !== '?') return
  if (getQuery(event).type === TRACKED_ITEMS_TYPE) return
  incCounter('poe2_dash_exchange_requests_total')
})
