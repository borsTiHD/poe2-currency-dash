import { resolveSecurityHeaders } from '~~/server/utils/securityHeaders'

export default defineEventHandler((event) => {
  setResponseHeaders(event, resolveSecurityHeaders())
})
