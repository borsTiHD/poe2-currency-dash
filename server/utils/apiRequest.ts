import type { H3Event } from 'h3'
import type { RateLimiter } from '~~/server/utils/rateLimit'
import { resolveClientIp } from '~~/server/utils/trustProxy'

/** Longest league, item id or other name taken from a query. */
export const MAX_PARAM_LENGTH = 200

/** Counts the request for its client, 429 with `Retry-After` above the limit. Returns the client the limiter counts. */
export function assertRateLimit(event: H3Event, limiter: RateLimiter, message = 'Too many history requests. Please slow down.'): string {
  const client = resolveClientIp(event)
  const { ok, retryAfterMs } = limiter.hit(client)
  if (ok) return client
  setResponseHeader(event, 'Retry-After', Math.max(1, Math.ceil(retryAfterMs / 1000)))
  throw createError({ statusCode: 429, statusMessage: message })
}

/** The required query parameter `league`; whether the league exists is up to `assertKnownLeague`. */
export function readLeagueParam(query: Record<string, unknown>): string {
  const { league } = query
  if (typeof league !== 'string' || !league || league.length > MAX_PARAM_LENGTH) throw createError({ statusCode: 400, statusMessage: 'Missing or invalid league' })
  return league
}
