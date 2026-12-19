import { serverLog } from '~~/server/utils/serverLog'

const KEYWORD_SOURCES = new Set(['self', 'none'])
const SOURCE_PATTERN = /^(?:\*|[a-z][a-z0-9+.-]*:(?:\/\/[a-z0-9*.-]+(?::(?:\d+|\*))?)?|[a-z0-9*.-]+(?::(?:\d+|\*))?)$/i
const DEFAULT_FRAME_ANCESTORS = '\'self\''

/**
 * Resolves the CSP `frame-ancestors` sources from `POE2_SECURITY_FRAME_ANCESTORS`
 * (default `self`; `none`, `*` or space-separated origins). Any invalid
 * source falls back to `'self'`, so the value can never inject directives.
 * Returns null for `*` (embedding allowed everywhere, no header).
 */
export function resolveFrameAncestors(raw: unknown = useRuntimeConfig().security?.frameAncestors): string | null {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value) return DEFAULT_FRAME_ANCESTORS
  const sources: string[] = []
  for (const token of value.split(/\s+/)) {
    const unquoted = token.replace(/^'(.*)'$/, '$1').toLowerCase()
    if (KEYWORD_SOURCES.has(unquoted)) {
      sources.push(`'${unquoted}'`)
    } else if (SOURCE_PATTERN.test(token)) {
      sources.push(token)
    } else {
      serverLog.warn(`[security] invalid POE2_SECURITY_FRAME_ANCESTORS source ${JSON.stringify(token)}, falling back to 'self'`)
      return DEFAULT_FRAME_ANCESTORS
    }
  }
  if (sources.includes('*')) return null
  return sources.join(' ')
}

export function buildSecurityHeaders(frameAncestors: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin'
  }
  if (frameAncestors) {
    headers['Content-Security-Policy'] = `frame-ancestors ${frameAncestors}`
    if (frameAncestors === '\'self\'') headers['X-Frame-Options'] = 'SAMEORIGIN'
    else if (frameAncestors === '\'none\'') headers['X-Frame-Options'] = 'DENY'
  }
  return headers
}

let cached: { raw: unknown, headers: Record<string, string> } | null = null

export function resolveSecurityHeaders(): Record<string, string> {
  const raw: unknown = useRuntimeConfig().security?.frameAncestors
  if (!cached || cached.raw !== raw) {
    cached = { raw, headers: buildSecurityHeaders(resolveFrameAncestors(raw)) }
  }
  return cached.headers
}
