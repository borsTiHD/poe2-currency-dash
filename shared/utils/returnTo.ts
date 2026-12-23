const PLACEHOLDER_ORIGIN = 'http://internal.invalid'
const MAX_LENGTH = 512
export const DEFAULT_RETURN_TO = '/'

/**
 * Page to open after the login, from an untrusted query value. Only paths inside the app are kept
 * (no other origin, no API routes, not the login page itself), everything else becomes `/`.
 */
export function sanitizeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.length > MAX_LENGTH) return DEFAULT_RETURN_TO
  // Browsers treat backslashes like slashes and drop control characters while parsing.
  if (/[\\\p{Cc}]/u.test(value)) return DEFAULT_RETURN_TO
  let url: URL
  try {
    url = new URL(value, PLACEHOLDER_ORIGIN)
  } catch {
    return DEFAULT_RETURN_TO
  }
  if (url.origin !== PLACEHOLDER_ORIGIN || url.pathname.startsWith('//')) return DEFAULT_RETURN_TO
  if (/^\/(?:api|login)(?:\/|$)/i.test(url.pathname)) return DEFAULT_RETURN_TO
  return `${url.pathname}${url.search}${url.hash}`
}
