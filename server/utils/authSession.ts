import { createHash, randomUUID } from 'node:crypto'
import type { H3Event } from 'h3'
import type { AuthRole, AuthSessionResponse, LoginMethod } from '~~/shared/types/poe'
import { ADMIN_REQUIRED_CODE, hasRole, parseAuthRole } from '~~/shared/utils/authRole'
import { resolveOidcState, type OidcConfig } from '~~/server/utils/oidcConfig'
import { resolveLoginState, type SessionConfig } from '~~/server/utils/loginConfig'
import type { OidcIdentity, OidcLoginRequest } from '~~/server/utils/oidcClient'
import { readSessionGeneration } from '~~/server/utils/authSessionGeneration'
import { serverLog } from '~~/server/utils/serverLog'

export const SESSION_COOKIE = 'poe2-dashboard-session'
export const LOGIN_COOKIE = 'poe2-dashboard-login'
const LOGIN_MAX_AGE_SECONDS = 10 * 60

type CookiePurpose = 'session' | 'login'

export interface AuthSession {
  subject: string
  name: string
  role: AuthRole
}

interface AuthSessionData extends AuthSession {
  fingerprint: string
  /** See `readSessionGeneration`; missing in sessions of older versions. */
  generation?: string
}

export interface LoginAttempt extends Pick<OidcLoginRequest, 'state' | 'nonce' | 'codeVerifier'> {
  returnTo: string
}

const COOKIE_NAMES: Record<CookiePurpose, string> = { session: SESSION_COOKIE, login: LOGIN_COOKIE }

function maxAge(config: SessionConfig, purpose: CookiePurpose): number {
  return purpose === 'session' ? config.sessionSeconds : LOGIN_MAX_AGE_SECONDS
}

/** Own key per cookie: every visitor can get a login cookie, so it must never be readable as a session. */
function sealOptions(config: SessionConfig, purpose: CookiePurpose) {
  return {
    name: COOKIE_NAMES[purpose],
    password: createHash('sha256').update(`${purpose}\u0000${config.sessionSecret}`).digest('hex'),
    maxAge: maxAge(config, purpose)
  }
}

function cookieOptions(event: H3Event, config: SessionConfig, purpose: CookiePurpose) {
  return {
    httpOnly: true,
    // Not `strict`: the browser comes back from the provider's site and has to send the login cookie.
    sameSite: 'lax' as const,
    secure: config.secureCookies ?? getRequestHeader(event, 'origin')?.startsWith('https://') ?? false,
    path: purpose === 'session' ? `${config.basePath}/` : `${config.basePath}/api/auth`
  }
}

async function writeSealedCookie(event: H3Event, config: SessionConfig, purpose: CookiePurpose, data: object): Promise<void> {
  const options = sealOptions(config, purpose)
  // A fresh entry instead of `useSession`, which would continue the id and age of a cookie sent by the browser.
  event.context.sessions ??= Object.create(null) as NonNullable<typeof event.context.sessions>
  event.context.sessions[options.name] = { id: randomUUID(), createdAt: Date.now(), data: { ...data } }
  setCookie(event, options.name, await sealSession(event, options), { ...cookieOptions(event, config, purpose), maxAge: options.maxAge })
}

/** Reads a cookie without side effects (`getSession` would hand every visitor a cookie). */
async function readSealedCookie(event: H3Event, config: SessionConfig, purpose: CookiePurpose): Promise<Record<string, unknown> | null> {
  const options = sealOptions(config, purpose)
  const sealed = getCookie(event, options.name)
  if (!sealed) return null
  try {
    return (await unsealSession(event, options, sealed)).data ?? null
  } catch {
    return null
  }
}

function clearSealedCookie(event: H3Event, config: SessionConfig, purpose: CookiePurpose): void {
  deleteCookie(event, COOKIE_NAMES[purpose], cookieOptions(event, config, purpose))
}

export async function startLoginAttempt(event: H3Event, config: SessionConfig, attempt: LoginAttempt): Promise<void> {
  await writeSealedCookie(event, config, 'login', attempt)
}

/** Login attempt of this browser; the cookie is removed, so a callback URL works only once. */
export async function takeLoginAttempt(event: H3Event, config: SessionConfig): Promise<LoginAttempt | null> {
  const data = await readSealedCookie(event, config, 'login')
  clearSealedCookie(event, config, 'login')
  const { state, nonce, codeVerifier, returnTo } = data ?? {}
  if (typeof state !== 'string' || typeof nonce !== 'string' || typeof codeVerifier !== 'string' || typeof returnTo !== 'string') return null
  return { state, nonce, codeVerifier, returnTo }
}

export async function startAuthSession(event: H3Event, config: SessionConfig, identity: Pick<OidcIdentity, 'subject' | 'name'>, role: AuthRole): Promise<void> {
  const generation = await readSessionGeneration()
  const data: AuthSessionData = { subject: identity.subject, name: identity.name, role, fingerprint: config.fingerprint, generation }
  await writeSealedCookie(event, config, 'session', data)
}

export function endAuthSession(event: H3Event, config: SessionConfig): void {
  clearSealedCookie(event, config, 'session')
}

/** False as well when the database cannot be read: then nobody counts as signed in. */
async function isCurrentGeneration(generation: unknown): Promise<boolean> {
  try {
    return (generation ?? '') === await readSessionGeneration()
  } catch (err) {
    serverLog.warn('[auth] sessions cannot be checked, the database is not readable', err)
    return false
  }
}

/** Session of this browser with its role; a valid session alone says nothing about admin rights. */
export async function readAuthSession(event: H3Event, config: SessionConfig): Promise<AuthSession | null> {
  const data = await readSealedCookie(event, config, 'session')
  if (!data || typeof data.subject !== 'string' || !data.subject || data.fingerprint !== config.fingerprint) return null
  const role = parseAuthRole(data.role)
  if (!role) return null
  if (!await isCurrentGeneration(data.generation)) return null
  return { subject: data.subject, name: typeof data.name === 'string' ? data.name : '', role }
}

export async function readAuthSessionInfo(event: H3Event): Promise<AuthSessionResponse> {
  const state = resolveLoginState()
  if (state.status !== 'ready') return { method: null, role: null, name: null }
  const session = await readAuthSession(event, state.config)
  return { method: state.method, role: session?.role ?? null, name: session?.name || null }
}

/**
 * Throws unless the request comes from someone signed in with at least this role: 401 without a session, 403 when the
 * role is not enough. A missing or broken login configuration locks everyone out (503).
 */
export async function requireRole(event: H3Event, role: AuthRole): Promise<{ config: SessionConfig, session: AuthSession }> {
  const state = resolveLoginState()
  if (state.status !== 'ready') throw createError({ statusCode: 503, statusMessage: 'Login is not configured' })
  const session = await readAuthSession(event, state.config)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Login required' })
  if (!hasRole(session.role, role)) {
    throw createError({ statusCode: 403, statusMessage: 'Admin rights required', data: { code: ADMIN_REQUIRED_CODE } })
  }
  return { config: state.config, session }
}

export async function requireAdmin(event: H3Event): Promise<SessionConfig> {
  return (await requireRole(event, 'admin')).config
}

/** Protects requests that change something against other sites, together with the `lax` cookie. */
export function assertSameOrigin(event: H3Event, config: SessionConfig): void {
  const origin = getRequestHeader(event, 'origin')
  if (!origin || (config.origin === null ? !isRequestHost(event, origin) : origin !== config.origin)) {
    throw createError({ statusCode: 403, statusMessage: 'Wrong origin' })
  }
}

/** A reverse proxy has to pass the original `Host` header on for this. */
function isRequestHost(event: H3Event, origin: string): boolean {
  if (!URL.canParse(origin)) return false
  const { protocol, host } = new URL(origin)
  return /^https?:$/.test(protocol) && host === getRequestHeader(event, 'host')?.toLowerCase()
}

/** The configured login (of one method), or 404 while there is none. */
export function requireLoginConfig(method?: LoginMethod): SessionConfig {
  const state = resolveLoginState()
  if (state.status !== 'ready' || (method && state.method !== method)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  return state.config
}

export function requireOidcConfig(): OidcConfig {
  const state = resolveOidcState()
  if (state.status !== 'ready') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  return state.config
}
