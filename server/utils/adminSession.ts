import { createHash, randomUUID } from 'node:crypto'
import type { H3Event } from 'h3'
import type { AdminSessionResponse } from '~~/shared/types/poe'
import { resolveOidcState, type OidcConfig } from '~~/server/utils/oidcConfig'
import type { OidcIdentity, OidcLoginRequest } from '~~/server/utils/oidcClient'
import { readSessionGeneration } from '~~/server/utils/adminSessionGeneration'
import { serverLog } from '~~/server/utils/serverLog'

export const SESSION_COOKIE = 'poe2-dashboard-session'
export const LOGIN_COOKIE = 'poe2-dashboard-login'
const LOGIN_MAX_AGE_SECONDS = 10 * 60

type CookiePurpose = 'session' | 'login'

interface AdminSessionData {
  subject: string
  name: string
  fingerprint: string
  /** See `readSessionGeneration`; missing in sessions of older versions. */
  generation?: string
}

export interface LoginAttempt extends Pick<OidcLoginRequest, 'state' | 'nonce' | 'codeVerifier'> {
  returnTo: string
}

const COOKIE_NAMES: Record<CookiePurpose, string> = { session: SESSION_COOKIE, login: LOGIN_COOKIE }

function maxAge(config: OidcConfig, purpose: CookiePurpose): number {
  return purpose === 'session' ? config.sessionSeconds : LOGIN_MAX_AGE_SECONDS
}

/** Own key per cookie: every visitor can get a login cookie, so it must never be readable as a session. */
function sealOptions(config: OidcConfig, purpose: CookiePurpose) {
  return {
    name: COOKIE_NAMES[purpose],
    password: createHash('sha256').update(`${purpose}\u0000${config.sessionSecret}`).digest('hex'),
    maxAge: maxAge(config, purpose)
  }
}

function cookieOptions(config: OidcConfig, purpose: CookiePurpose) {
  return {
    httpOnly: true,
    // Not `strict`: the browser comes back from the provider's site and has to send the login cookie.
    sameSite: 'lax' as const,
    secure: config.secureCookies,
    path: purpose === 'session' ? `${config.basePath}/` : `${config.basePath}/api/auth`
  }
}

async function writeSealedCookie(event: H3Event, config: OidcConfig, purpose: CookiePurpose, data: object): Promise<void> {
  const options = sealOptions(config, purpose)
  // A fresh entry instead of `useSession`, which would continue the id and age of a cookie sent by the browser.
  event.context.sessions ??= Object.create(null) as NonNullable<typeof event.context.sessions>
  event.context.sessions[options.name] = { id: randomUUID(), createdAt: Date.now(), data: { ...data } }
  setCookie(event, options.name, await sealSession(event, options), { ...cookieOptions(config, purpose), maxAge: options.maxAge })
}

/** Reads a cookie without side effects (`getSession` would hand every visitor a cookie). */
async function readSealedCookie(event: H3Event, config: OidcConfig, purpose: CookiePurpose): Promise<Record<string, unknown> | null> {
  const options = sealOptions(config, purpose)
  const sealed = getCookie(event, options.name)
  if (!sealed) return null
  try {
    return (await unsealSession(event, options, sealed)).data ?? null
  } catch {
    return null
  }
}

function clearSealedCookie(event: H3Event, config: OidcConfig, purpose: CookiePurpose): void {
  deleteCookie(event, COOKIE_NAMES[purpose], cookieOptions(config, purpose))
}

export async function startLoginAttempt(event: H3Event, config: OidcConfig, attempt: LoginAttempt): Promise<void> {
  await writeSealedCookie(event, config, 'login', attempt)
}

/** Login attempt of this browser; the cookie is removed, so a callback URL works only once. */
export async function takeLoginAttempt(event: H3Event, config: OidcConfig): Promise<LoginAttempt | null> {
  const data = await readSealedCookie(event, config, 'login')
  clearSealedCookie(event, config, 'login')
  const { state, nonce, codeVerifier, returnTo } = data ?? {}
  if (typeof state !== 'string' || typeof nonce !== 'string' || typeof codeVerifier !== 'string' || typeof returnTo !== 'string') return null
  return { state, nonce, codeVerifier, returnTo }
}

export async function startAdminSession(event: H3Event, config: OidcConfig, identity: Pick<OidcIdentity, 'subject' | 'name'>): Promise<void> {
  const generation = await readSessionGeneration()
  const data: AdminSessionData = { subject: identity.subject, name: identity.name, fingerprint: config.fingerprint, generation }
  await writeSealedCookie(event, config, 'session', data)
}

export function endAdminSession(event: H3Event, config: OidcConfig): void {
  clearSealedCookie(event, config, 'session')
}

/** False as well when the database cannot be read: then nobody counts as signed in. */
async function isCurrentGeneration(generation: unknown): Promise<boolean> {
  try {
    return (generation ?? '') === await readSessionGeneration()
  } catch (err) {
    serverLog.warn('[auth] admin sessions cannot be checked, the database is not readable', err)
    return false
  }
}

/** Only admins get a session, so a valid one is enough. */
export async function readAdminSession(event: H3Event, config: OidcConfig): Promise<{ subject: string, name: string } | null> {
  const data = await readSealedCookie(event, config, 'session')
  if (!data || typeof data.subject !== 'string' || !data.subject || data.fingerprint !== config.fingerprint) return null
  if (!await isCurrentGeneration(data.generation)) return null
  return { subject: data.subject, name: typeof data.name === 'string' ? data.name : '' }
}

export async function readAdminSessionInfo(event: H3Event): Promise<AdminSessionResponse> {
  const state = resolveOidcState()
  if (state.status !== 'ready') return { enabled: false, admin: false, name: null }
  const session = await readAdminSession(event, state.config)
  return { enabled: true, admin: session !== null, name: session?.name || null }
}

/** Throws unless the request comes from a signed-in admin. A missing or broken login configuration locks everyone out. */
export async function requireAdmin(event: H3Event): Promise<OidcConfig> {
  const state = resolveOidcState()
  if (state.status !== 'ready') throw createError({ statusCode: 503, statusMessage: 'Login is not configured' })
  if (!await readAdminSession(event, state.config)) throw createError({ statusCode: 401, statusMessage: 'Login required' })
  return state.config
}

/** Protects requests that change something against other sites, together with the `lax` cookie. */
export function assertSameOrigin(event: H3Event, config: OidcConfig): void {
  if (getRequestHeader(event, 'origin') !== config.origin) {
    throw createError({ statusCode: 403, statusMessage: 'Wrong origin' })
  }
}

/** The configured login, or 404 while there is none. */
export function requireOidcConfig(): OidcConfig {
  const state = resolveOidcState()
  if (state.status !== 'ready') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  return state.config
}
