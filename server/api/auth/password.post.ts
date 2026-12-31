import type { PasswordErrorData } from '~~/shared/types/poe'
import { allowsPasswordLogin } from '~~/shared/utils/privateHost'
import { isAdminPassword, passwordClientLimiter, passwordServerLimiter } from '~~/server/utils/adminPassword'
import { assertSameOrigin, requireLoginConfig, startAuthSession } from '~~/server/utils/authSession'
import { readJsonBody } from '~~/server/utils/jsonBody'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveClientIp } from '~~/server/utils/trustProxy'

const MAX_BODY_BYTES = 2048

function refuse(statusCode: number, statusMessage: string, code: PasswordErrorData['code']) {
  return createError({ statusCode, statusMessage, data: { code } satisfies PasswordErrorData })
}

/** Login with POE2_ADMIN_PASSWORD; 404 while OIDC or no login is configured. */
export default defineEventHandler(async (event) => {
  const config = requireLoginConfig('password')
  setResponseHeader(event, 'cache-control', 'no-store')
  assertSameOrigin(event, config)
  if (!allowsPasswordLogin(new URL(getRequestHeader(event, 'origin')!))) {
    throw refuse(403, 'Password login needs https outside of private networks', 'insecure')
  }
  // Before the body is read, so requests with a refused body count as well.
  const client = passwordClientLimiter.hit(resolveClientIp(event))
  const limit = client.ok ? passwordServerLimiter.hit('all') : client
  if (!limit.ok) {
    setResponseHeader(event, 'retry-after', Math.ceil(limit.retryAfterMs / 1000))
    throw refuse(429, 'Too many login attempts', 'tooMany')
  }
  const { password } = await readJsonBody(event, MAX_BODY_BYTES)
  if (!isAdminPassword(password)) {
    serverLog.warn('[auth] login refused: wrong admin password')
    throw refuse(401, 'Wrong password', 'wrong')
  }
  await startAuthSession(event, config, { subject: 'admin-password', name: '' }, 'admin')
  serverLog.info('[auth] admin signed in with the password')
  return { ok: true }
})
