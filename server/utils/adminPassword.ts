import { createHash, scryptSync, timingSafeEqual } from 'node:crypto'
import type { LoginState } from '~~/server/utils/loginConfig'
import { resolveAdminSessionSeconds } from '~~/server/utils/limits'
import { createRateLimiter } from '~~/server/utils/rateLimit'

export const MIN_ADMIN_PASSWORD_LENGTH = 12
const TOO_SIMPLE = 'POE2_ADMIN_PASSWORD must contain more than a number, true/false or JSON'

/** Attempts per client and for the whole server; correct passwords count as well. */
export const passwordClientLimiter = createRateLimiter({ max: 10, windowMs: 5 * 60_000 })
export const passwordServerLimiter = createRateLimiter({ max: 100, windowMs: 10 * 60_000 })

let derived: { password: string, secret: string } | null = null

/** Key of the session cookies. Slow to compute on purpose: a stolen cookie must not make guessing the password easy. */
function deriveSessionSecret(password: string): string {
  if (derived?.password !== password) {
    derived = { password, secret: scryptSync(password, 'poe2-dashboard-admin-session', 32).toString('base64url') }
  }
  return derived.secret
}

function readAdminPassword(): { password: string, problem: string | null } {
  const raw: unknown = (useRuntimeConfig() as { admin?: { password?: unknown } }).admin?.password
  if (raw === undefined || raw === null || raw === '') return { password: '', problem: null }
  // Nitro turns values like `123` or `true` into other types, which may change them.
  if (typeof raw !== 'string') return { password: '', problem: TOO_SIMPLE }
  const password = raw.trim()
  if (password.length >= MIN_ADMIN_PASSWORD_LENGTH) return { password, problem: null }
  return { password: '', problem: `POE2_ADMIN_PASSWORD must have at least ${MIN_ADMIN_PASSWORD_LENGTH} characters` }
}

/** Login with `POE2_ADMIN_PASSWORD`, for servers without an OIDC provider. */
export function resolvePasswordState(): LoginState {
  const { password, problem } = readAdminPassword()
  if (problem) return { status: 'incomplete', problems: [problem] }
  if (!password) return { status: 'off' }
  return {
    status: 'ready',
    method: 'password',
    config: {
      origin: null,
      secureCookies: null,
      basePath: (useRuntimeConfig().app?.baseURL ?? '/').replace(/\/+$/, ''),
      sessionSecret: deriveSessionSecret(password),
      sessionSeconds: resolveAdminSessionSeconds(),
      fingerprint: 'password'
    }
  }
}

export function isAdminPassword(value: unknown): boolean {
  const { password } = readAdminPassword()
  if (!password || typeof value !== 'string') return false
  const digest = (text: string) => createHash('sha256').update(text).digest()
  return timingSafeEqual(digest(value), digest(password))
}
