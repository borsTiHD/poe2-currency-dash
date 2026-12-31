import { findIconArt, isItemArt, loadItemArt, readItemArt } from '~~/server/utils/itemArt'
import { createRateLimiter } from '~~/server/utils/rateLimit'
import { assertRateLimit, MAX_PARAM_LENGTH } from '~~/server/utils/apiRequest'

const BROWSER_CACHE_SECONDS = 30 * 24 * 60 * 60
/** Only pictures that have to be loaded first count; one page can show more than a hundred of them. */
const downloadRateLimiter = createRateLimiter({ max: 400, windowMs: 60_000 })

const isParam = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= MAX_PARAM_LENGTH

/**
 * Picture of an item. Goes through this server, so visitors do not contact RePoE's host themselves and every
 * picture is only loaded once.
 *
 * Query, one of:
 * - icon: icon name of an exchange item (`itemIconName`), items of `shared/data/gggItems.json`
 * - path: picture path of a base type or unique, one of `shared/data/itemArt.json`
 */
export default defineEventHandler(async (event) => {
  const { icon, path: requested } = getQuery(event)
  if (!isParam(icon) && !isParam(requested)) throw createError({ statusCode: 400, statusMessage: 'Missing or invalid path or icon' })
  const path = isParam(icon) ? findIconArt(icon) : isParam(requested) && await isItemArt(requested) ? requested : undefined
  if (!path) throw createError({ statusCode: 404, statusMessage: 'Unknown picture' })
  let picture = await readItemArt(path)
  if (!picture) {
    assertRateLimit(event, downloadRateLimiter, 'Too many picture requests. Please slow down.')
    picture = await loadItemArt(path)
  }
  if (!picture) throw createError({ statusCode: 503, statusMessage: 'Picture not available right now' })
  setResponseHeader(event, 'Content-Type', 'image/webp')
  setResponseHeader(event, 'Cache-Control', `public, max-age=${BROWSER_CACHE_SECONDS}`)
  return picture
})
