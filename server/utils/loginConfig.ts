import type { LoginMethod } from '~~/shared/types/poe'
import { resolvePasswordState } from '~~/server/utils/adminPassword'
import { resolveOidcState } from '~~/server/utils/oidcConfig'
import { serverLog } from '~~/server/utils/serverLog'

/** What the sessions need to know about the configured login. */
export interface SessionConfig {
  /** Public origin of the dashboard; null = not configured, the address of each request counts. */
  origin: string | null
  /** Null = decided by the address of the request. */
  secureCookies: boolean | null
  /** Path prefix of the dashboard (`NUXT_APP_BASE_URL`) without a trailing slash, usually empty. */
  basePath: string
  sessionSecret: string
  sessionSeconds: number
  /** Changes with the settings that decide who may sign in with which role; sessions of an older configuration are not accepted. */
  fingerprint: string
}

export type LoginState
  = | { status: 'off' }
    | { status: 'incomplete', problems: string[] }
    | { status: 'ready', method: LoginMethod, config: SessionConfig }

/** There is only one login at a time. Any OIDC setting switches the password off, also while OIDC is incomplete. */
export function resolveLoginState(): LoginState {
  const oidc = resolveOidcState()
  if (oidc.status === 'off') return resolvePasswordState()
  return oidc.status === 'ready' ? { ...oidc, method: 'oidc' } : oidc
}

export function warnAboutLogin(): void {
  const oidc = resolveOidcState()
  const password = resolvePasswordState()
  if (oidc.status === 'incomplete') {
    serverLog.warn(`[auth] OIDC login is off, the configuration is incomplete: ${oidc.problems.join('; ')} (see docs/authentication.md)`)
  }
  if (oidc.status !== 'off') {
    if (password.status !== 'off') serverLog.warn('[auth] POE2_ADMIN_PASSWORD is ignored because OIDC settings are present')
    return
  }
  if (password.status === 'incomplete') {
    serverLog.warn(`[auth] password login is off: ${password.problems.join('; ')} (see docs/authentication.md)`)
  } else if (password.status === 'ready') {
    serverLog.warn('[auth] the admin area is only protected by POE2_ADMIN_PASSWORD. This is meant for private use; use an OIDC login for a public server (see docs/authentication.md)')
  }
}
