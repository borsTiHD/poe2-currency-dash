import { assertSameOrigin, endAdminSession, requireOidcConfig } from '~~/server/utils/adminSession'

/** Ends the session of the dashboard; the one at the provider stays. */
export default defineEventHandler((event) => {
  const config = requireOidcConfig()
  assertSameOrigin(event, config)
  setResponseHeader(event, 'cache-control', 'no-store')
  endAdminSession(event, config)
  return { ok: true }
})
