import { endAuthSession, startAuthSession, requireOidcConfig, takeLoginAttempt } from '~~/server/utils/authSession'
import { assertAuthRateLimit, redirectToLoginPage } from '~~/server/utils/authResponse'
import { describeOidcError, finishOidcLogin, isOidcUnavailable, type OidcIdentity } from '~~/server/utils/oidcClient'
import { resolveAuthRole } from '~~/server/utils/oidcConfig'
import { serverLog } from '~~/server/utils/serverLog'

export default defineEventHandler(async (event) => {
  const config = requireOidcConfig()
  setResponseHeader(event, 'cache-control', 'no-store')
  assertAuthRateLimit(event)
  const attempt = await takeLoginAttempt(event, config)
  if (!attempt) return await redirectToLoginPage(event, config, 'expired')

  let identity: OidcIdentity
  try {
    identity = await finishOidcLogin(config, getRequestURL(event).search, attempt)
  } catch (err) {
    serverLog.warn(`[auth] login failed: ${describeOidcError(err)}`)
    const denied = (err as { error?: unknown } | null)?.error === 'access_denied'
    const reason = denied ? 'denied' : isOidcUnavailable(err) ? 'unavailable' : 'failed'
    return await redirectToLoginPage(event, config, reason, attempt.returnTo)
  }

  if (!identity.groups) {
    serverLog.warn('[auth] login refused: the provider sent no groups (check POE2_OIDC_SCOPES, POE2_OIDC_GROUPS_CLAIM and the consent of the user)')
    return await redirectToLoginPage(event, config, 'noGroups', attempt.returnTo)
  }
  const role = resolveAuthRole(config, identity.groups)
  if (!role) {
    // An earlier session of this browser may stem from a group that was taken away since.
    endAuthSession(event, config)
    serverLog.warn(`[auth] login refused: user is not in the group of POE2_OIDC_ADMIN_GROUP${config.userGroup ? ' or POE2_OIDC_USER_GROUP' : ''}`)
    return await redirectToLoginPage(event, config, config.userGroup ? 'noAccess' : 'forbidden', attempt.returnTo)
  }
  try {
    await startAuthSession(event, config, identity, role)
  } catch (err) {
    serverLog.error('[auth] login failed: the session could not be created', err)
    return await redirectToLoginPage(event, config, 'failed', attempt.returnTo)
  }
  serverLog.info(`[auth] ${role} signed in`)
  return await sendRedirect(event, `${config.basePath}${attempt.returnTo}`)
})
