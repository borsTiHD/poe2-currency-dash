import { sanitizeReturnTo } from '~~/shared/utils/returnTo'
import { requireOidcConfig, startLoginAttempt } from '~~/server/utils/adminSession'
import { assertAuthRateLimit, redirectToLoginPage } from '~~/server/utils/authResponse'
import { createOidcLoginRequest, describeOidcError, type OidcLoginRequest } from '~~/server/utils/oidcClient'
import { serverLog } from '~~/server/utils/serverLog'

export default defineEventHandler(async (event) => {
  const config = requireOidcConfig()
  setResponseHeader(event, 'cache-control', 'no-store')
  assertAuthRateLimit(event)
  const returnTo = sanitizeReturnTo(getQuery(event).returnTo)
  let request: OidcLoginRequest
  try {
    request = await createOidcLoginRequest(config)
  } catch (err) {
    serverLog.warn(`[auth] OIDC provider not usable: ${describeOidcError(err)}`)
    return await redirectToLoginPage(event, config, 'unavailable', returnTo)
  }
  const { url, state, nonce, codeVerifier } = request
  await startLoginAttempt(event, config, { state, nonce, codeVerifier, returnTo })
  return await sendRedirect(event, url.href)
})
