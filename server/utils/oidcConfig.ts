import { createHash } from 'node:crypto'
import type { AuthRole } from '~~/shared/types/poe'
import { resolveOidcSessionSeconds } from '~~/server/utils/limits'
import { serverLog } from '~~/server/utils/serverLog'

export const OIDC_CALLBACK_PATH = '/api/auth/callback'
export const MIN_SESSION_SECRET_LENGTH = 32
const DEFAULT_SCOPES = 'openid profile groups'
const DEFAULT_GROUPS_CLAIM = 'groups'
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

export interface OidcConfig {
  issuer: URL
  clientId: string
  clientSecret: string
  /** Callback URL as registered at the provider. */
  redirectUrl: string
  /** Public origin of the dashboard, taken from the callback URL and never from request headers. */
  origin: string
  /** Path prefix of the dashboard (`NUXT_APP_BASE_URL`) without a trailing slash, usually empty. */
  basePath: string
  secureCookies: boolean
  adminGroup: string
  /** Members may sign in without admin rights; empty = only admins can sign in. */
  userGroup: string
  sessionSecret: string
  scopes: string
  groupsClaim: string
  sessionSeconds: number
  /** Changes with the settings that decide who may sign in with which role; sessions of an older configuration are not accepted. */
  fingerprint: string
}

export type OidcState
  = | { status: 'off' }
    | { status: 'incomplete', problems: string[] }
    | { status: 'ready', config: OidcConfig }

function parseSecureUrl(value: string): URL | null {
  try {
    const url = new URL(value)
    if (url.username || url.password || url.search || url.hash) return null
    if (url.protocol === 'https:') return url
    return url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname) ? url : null
  } catch {
    return null
  }
}

/**
 * Reads the `POE2_OIDC_*` settings. `off` = nothing set, `incomplete` = the login stays off and `problems` says why
 * (variable names only, never values). Read at call time like all other settings.
 */
export function resolveOidcState(): OidcState {
  const raw = (useRuntimeConfig() as { oidc?: Record<string, unknown> }).oidc ?? {}
  const problems: string[] = []
  let anySet = false

  /** Nitro turns values like `123` or `true` into other types, which may change them (`1e3`, long numbers). */
  const text = (key: string, variable: string): string => {
    const value = raw[key]
    if (value === undefined || value === null || value === '') return ''
    if (typeof value !== 'string') {
      anySet = true
      problems.push(`${variable} must contain more than a number, true/false or JSON`)
      return ''
    }
    return value.trim()
  }
  const required = (key: string, variable: string): string => {
    const before = problems.length
    const value = text(key, variable)
    if (value) anySet = true
    else if (problems.length === before) problems.push(`${variable} is not set`)
    return value
  }

  const issuerRaw = required('issuer', 'POE2_OIDC_ISSUER')
  const clientId = required('clientId', 'POE2_OIDC_CLIENT_ID')
  const clientSecret = required('clientSecret', 'POE2_OIDC_CLIENT_SECRET')
  const redirectRaw = required('redirectUrl', 'POE2_OIDC_REDIRECT_URL')
  const adminGroup = required('adminGroup', 'POE2_OIDC_ADMIN_GROUP')
  const sessionSecret = required('sessionSecret', 'POE2_OIDC_SESSION_SECRET')
  if (!anySet) return { status: 'off' }

  const userGroup = text('userGroup', 'POE2_OIDC_USER_GROUP')
  const scopes = text('scopes', 'POE2_OIDC_SCOPES') || DEFAULT_SCOPES
  const groupsClaim = text('groupsClaim', 'POE2_OIDC_GROUPS_CLAIM') || DEFAULT_GROUPS_CLAIM

  const issuer = issuerRaw ? parseSecureUrl(issuerRaw) : null
  if (issuerRaw && !issuer) problems.push('POE2_OIDC_ISSUER must be an https URL (http only for localhost)')
  const redirect = redirectRaw ? parseSecureUrl(redirectRaw) : null
  if (redirectRaw && !redirect) {
    problems.push('POE2_OIDC_REDIRECT_URL must be an https URL (http only for localhost)')
  } else if (redirect && !redirect.pathname.endsWith(OIDC_CALLBACK_PATH)) {
    problems.push(`POE2_OIDC_REDIRECT_URL must end with ${OIDC_CALLBACK_PATH}`)
  }
  if (sessionSecret && sessionSecret.length < MIN_SESSION_SECRET_LENGTH) {
    problems.push(`POE2_OIDC_SESSION_SECRET must have at least ${MIN_SESSION_SECRET_LENGTH} characters`)
  }
  if (!scopes.split(/\s+/).includes('openid')) problems.push('POE2_OIDC_SCOPES must contain openid')
  if (problems.length || !issuer || !redirect) return { status: 'incomplete', problems }

  return {
    status: 'ready',
    config: {
      issuer,
      clientId,
      clientSecret,
      redirectUrl: redirect.href,
      origin: redirect.origin,
      basePath: redirect.pathname.slice(0, -OIDC_CALLBACK_PATH.length),
      secureCookies: redirect.protocol === 'https:',
      adminGroup,
      userGroup,
      sessionSecret,
      scopes,
      groupsClaim,
      sessionSeconds: resolveOidcSessionSeconds(),
      fingerprint: createHash('sha256').update(JSON.stringify([issuer.href, clientId, groupsClaim, adminGroup, userGroup])).digest('base64url')
    }
  }
}

/** Role of someone with these groups, null = may not sign in. */
export function resolveAuthRole(config: Pick<OidcConfig, 'adminGroup' | 'userGroup'>, groups: string[]): AuthRole | null {
  if (groups.includes(config.adminGroup)) return 'admin'
  return config.userGroup && groups.includes(config.userGroup) ? 'user' : null
}

export function warnAboutOidc(): void {
  const state = resolveOidcState()
  if (state.status === 'incomplete') {
    serverLog.warn(`[auth] OIDC login is off, the configuration is incomplete: ${state.problems.join('; ')} (see docs/authentication.md)`)
  }
}
