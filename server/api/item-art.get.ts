import { isItemArt, loadItemArt } from '~~/server/utils/itemArt'
import { createRateLimiter } from '~~/server/utils/rateLimit'
import { resolveClientIp } from '~~/server/utils/trustProxy'

const MAX_PATH_LENGTH = 200
const BROWSER_CACHE_SECONDS = 30 * 24 * 60 * 60
const itemArtRateLimiter = createRateLimiter({ max: 60, windowMs: 60_000 })

/**
 * Picture of an item for the item preview. Goes through this server, so visitors do not contact RePoE's host themselves.
 *
 * Query: path (required, one of `shared/data/itemArt.json`)
 */
export default defineEventHandler(async (event) => {
  const limit = itemArtRateLimiter.hit(resolveClientIp(event))
  if (!limit.ok) {
    setResponseHeader(event, 'Retry-After', Math.max(1, Math.ceil(limit.retryAfterMs / 1000)))
    throw createError({ statusCode: 429, statusMessage: 'Too many picture requests. Please slow down.' })
  }
  const { path } = getQuery(event)
  if (typeof path !== 'string' || !path || path.length > MAX_PATH_LENGTH) throw createError({ statusCode: 400, statusMessage: 'Missing or invalid path' })
  if (!await isItemArt(path)) throw createError({ statusCode: 404, statusMessage: 'Unknown picture' })
  const picture = await loadItemArt(path)
  if (!picture) throw createError({ statusCode: 503, statusMessage: 'Picture not available right now' })
  setResponseHeader(event, 'Content-Type', 'image/webp')
  setResponseHeader(event, 'Cache-Control', `public, max-age=${BROWSER_CACHE_SECONDS}`)
  return picture
})
