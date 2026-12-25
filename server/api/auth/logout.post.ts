import { assertSameOrigin, endAuthSession, requireLoginConfig } from '~~/server/utils/authSession'

/** Ends the session of the dashboard; the one at the provider stays. */
export default defineEventHandler((event) => {
  const config = requireLoginConfig()
  assertSameOrigin(event, config)
  setResponseHeader(event, 'cache-control', 'no-store')
  endAuthSession(event, config)
  return { ok: true }
})
