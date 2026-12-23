import type { H3Event } from 'h3'
import type { LoginFailureReason } from '~~/shared/types/poe'
import { DEFAULT_RETURN_TO } from '~~/shared/utils/returnTo'
import type { OidcConfig } from '~~/server/utils/oidcConfig'
import { createRateLimiter } from '~~/server/utils/rateLimit'
import { resolveClientIp } from '~~/server/utils/trustProxy'

/** Login starts and callbacks per client; a login needs two of them. */
export const authRateLimiter = createRateLimiter({ max: 40, windowMs: 60_000 })

export function assertAuthRateLimit(event: H3Event): void {
  const { ok, retryAfterMs } = authRateLimiter.hit(resolveClientIp(event))
  if (ok) return
  setResponseHeader(event, 'retry-after', Math.ceil(retryAfterMs / 1000))
  throw createError({ statusCode: 429, statusMessage: 'Too many login attempts' })
}

/** Failed logins end on the login page, which explains the reason and does not start another attempt by itself. */
export async function redirectToLoginPage(event: H3Event, config: OidcConfig, reason: LoginFailureReason, returnTo = DEFAULT_RETURN_TO) {
  const query = new URLSearchParams({ reason })
  if (returnTo !== DEFAULT_RETURN_TO) query.set('returnTo', returnTo)
  return await sendRedirect(event, `${config.basePath}/login?${query.toString()}`)
}
