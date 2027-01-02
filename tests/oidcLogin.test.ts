import * as h3 from 'h3'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthSessionResponse } from '~~/shared/types/poe'
import { createTestBrowser, type TestBrowser } from './helpers/browser'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'
import { TEST_CLIENT_ID, TEST_ISSUER, createTestProvider } from './helpers/oidcProvider'

const ORIGIN = 'https://poe2.example.test'
const NOW = Date.UTC(2026, 11, 23, 12, 0, 0)
const db = useTempDatabase('oidc-login')

const generation = vi.hoisted(() => ({ readable: true }))
vi.mock('~~/server/utils/authSessionGeneration', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~~/server/utils/authSessionGeneration')>()
  return {
    ...actual,
    readSessionGeneration: () => generation.readable ? actual.readSessionGeneration() : Promise.reject(new Error('database is gone'))
  }
})

function oidcSettings(): Record<string, unknown> {
  return {
    issuer: TEST_ISSUER,
    clientId: TEST_CLIENT_ID,
    clientSecret: 'client-secret-value',
    redirectUrl: `${ORIGIN}/api/auth/callback`,
    adminGroup: 'poe2_admins',
    sessionSecret: 'a-long-enough-session-secret-for-tests',
    sessionHours: 8
  }
}

const runtime = {
  public: { appVersion: '1.0.0' },
  updateCheck: { enabled: false },
  contact: 'operator@example.com',
  serverLogLevel: 'warn',
  exchangeProvider: 'poe.ninja',
  serverInfo: { enabled: true as unknown, access: 'admin' as unknown },
  snapshot: { leagues: 'Standard', types: 'Currency', intervalMinutes: 60, retentionDays: 125 },
  trade: { enabled: false, searchEnabled: false, itemIntervalMinutes: 120 },
  oidc: oidcSettings()
}

// The real h3 helpers instead of the minimal stand-ins: cookies and redirects are the point here.
installNitroGlobals(runtime)
Object.assign(globalThis, h3)

const { authRateLimiter } = await import('~~/server/utils/authResponse')
const { resetOidcClientCache } = await import('~~/server/utils/oidcClient')
const { LOGIN_COOKIE, SESSION_COOKIE, requireRole } = await import('~~/server/utils/authSession')

const { startNewSessionGeneration } = await import('~~/server/utils/authSessionGeneration')

const router = h3.createRouter()
  .get('/api/auth/login', (await import('~~/server/api/auth/login.get')).default)
  .get('/api/auth/callback', (await import('~~/server/api/auth/callback.get')).default)
  .get('/api/auth/session', (await import('~~/server/api/auth/session.get')).default)
  .post('/api/auth/logout', (await import('~~/server/api/auth/logout.post')).default)
  .get('/test/user', h3.defineEventHandler(async event => (await requireRole(event, 'user')).session))
  .get('/api/server-info', (await import('~~/server/api/server-info.get')).default)
  .get('/api/server-info/rate-limits', (await import('~~/server/api/server-info/rate-limits.get')).default)
  .get('/api/server-info/update', (await import('~~/server/api/server-info/update.get')).default)
const app = h3.createApp({ onError: () => {} })
app.use(router)
const handle = h3.toWebHandler(app)

let provider: ReturnType<typeof createTestProvider>
let warn: ReturnType<typeof vi.spyOn>

const createBrowser = () => createTestBrowser(handle)
type Browser = TestBrowser

async function startLogin(browser: Browser, returnTo = '/server-info?tab=alerts'): Promise<URL> {
  const response = await browser.request(`/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`)
  expect(response.status).toBe(302)
  return provider.authorize(response.headers.get('location')!)
}

async function finishLogin(browser: Browser, callback: URL): Promise<string> {
  const response = await browser.request(`${callback.pathname}${callback.search}`)
  expect(response.status).toBe(302)
  return response.headers.get('location')!
}

async function login(browser: Browser): Promise<string> {
  return await finishLogin(browser, await startLogin(browser))
}

async function readSession(browser: Browser): Promise<AuthSessionResponse> {
  return await (await browser.request('/api/auth/session')).json() as AuthSessionResponse
}

async function serverInfoStatus(browser: Browser): Promise<number[]> {
  return [
    (await browser.request('/api/server-info')).status,
    (await browser.request('/api/server-info/rate-limits')).status,
    (await browser.request('/api/server-info/update')).status
  ]
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  generation.readable = true
  runtime.oidc = oidcSettings()
  runtime.serverInfo = { enabled: true, access: 'admin' }
  authRateLimiter.reset()
  resetOidcClientCache()
  provider = createTestProvider()
  vi.stubGlobal('fetch', provider.fetch)
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
})

afterAll(() => {
  vi.useRealTimers()
  db.cleanup()
})

describe('OIDC login', () => {
  it('signs an admin in and returns to the requested page', async () => {
    const browser = createBrowser()
    const start = await browser.request('/api/auth/login?returnTo=/server-info')
    const authorization = new URL(start.headers.get('location')!)
    expect(authorization.origin).toBe(TEST_ISSUER)
    expect(Object.fromEntries(authorization.searchParams)).toMatchObject({
      client_id: TEST_CLIENT_ID,
      response_type: 'code',
      redirect_uri: `${ORIGIN}/api/auth/callback`,
      scope: 'openid profile groups',
      code_challenge_method: 'S256'
    })
    expect(await login(browser)).toBe('/server-info?tab=alerts')
    expect(await readSession(browser)).toEqual({ method: 'oidc', role: 'admin', name: 'Exile' })
    expect(await serverInfoStatus(browser)).toEqual([200, 200, 200])
  })

  it('sets protected cookies and leaves no login cookie or readable data behind', async () => {
    const browser = createBrowser()
    await login(browser)
    expect(browser.jar.has(LOGIN_COOKIE)).toBe(false)
    const session = browser.setCookies.find(cookie => cookie.startsWith(`${SESSION_COOKIE}=`))!
    expect(session).toMatch(/HttpOnly/i)
    expect(session).toMatch(/Secure/i)
    expect(session).toMatch(/SameSite=Lax/i)
    expect(session).toMatch(/Max-Age=28800/i)
    expect(browser.setCookies.join()).not.toMatch(/Exile|user-1|secret-access-token/)
  })

  it('does not send the contact of the operator to the provider', async () => {
    await login(createBrowser())
    expect(provider.requests.length).toBeGreaterThan(2)
    for (const { userAgent } of provider.requests) {
      expect(userAgent).toContain('poe2-currency-dash/1.0.0')
      expect(userAgent).not.toContain('operator@example.com')
    }
  })

  it('gives visitors no cookie', async () => {
    const browser = createBrowser()
    expect(await readSession(browser)).toEqual({ method: 'oidc', role: null, name: null })
    expect(await serverInfoStatus(browser)).toEqual([401, 401, 401])
    expect(browser.setCookies).toEqual([])
  })

  it('refuses users outside the admin group', async () => {
    provider.idToken = { groups: ['family', 'POE2_ADMINS'] }
    const browser = createBrowser()
    expect(await login(browser)).toBe('/login?reason=forbidden&returnTo=%2Fserver-info%3Ftab%3Dalerts')
    expect((await readSession(browser)).role).toBeNull()
    expect(await serverInfoStatus(browser)).toEqual([401, 401, 401])
  })

  it('reads the groups from the user info when the ID token has none', async () => {
    provider.idToken = {}
    provider.userInfo = { name: 'From user info', groups: ['poe2_admins'] }
    const browser = createBrowser()
    expect(await login(browser)).toBe('/server-info?tab=alerts')
    expect((await readSession(browser)).name).toBe('From user info')
  })

  it('explains missing groups', async () => {
    provider.idToken = {}
    const browser = createBrowser()
    expect(await login(browser)).toContain('/login?reason=noGroups')
    expect((await readSession(browser)).role).toBeNull()
  })

  it('rejects a changed state, a foreign nonce, a wrong audience, an expired ID token and a bad signature', async () => {
    const browser = createBrowser()
    const callback = await startLogin(browser)
    callback.searchParams.set('state', 'other')
    expect(await finishLogin(browser, callback)).toContain('reason=failed')
    for (const claims of [{ nonce: 'other' }, { aud: 'other-client' }, { iss: 'https://evil.example.test' }, { exp: NOW / 1000 - 3600 }]) {
      provider.idToken = { groups: ['poe2_admins'], ...claims }
      expect(await login(browser), JSON.stringify(claims)).toContain('reason=failed')
    }
    provider.idToken = { groups: ['poe2_admins'] }
    provider.validSignature = false
    expect(await login(browser)).toContain('reason=failed')
    expect((await readSession(browser)).role).toBeNull()
  })

  it('accepts a callback only once, in the same browser and within ten minutes', async () => {
    const browser = createBrowser()
    const callback = await startLogin(browser)
    expect(await finishLogin(createBrowser(), callback)).toBe('/login?reason=expired')
    expect(await finishLogin(browser, callback)).toBe('/server-info?tab=alerts')
    expect(await finishLogin(browser, callback)).toBe('/login?reason=expired')

    const late = createBrowser()
    const lateCallback = await startLogin(late)
    vi.setSystemTime(NOW + 11 * 60_000)
    expect(await finishLogin(late, lateCallback)).toBe('/login?reason=expired')
  })

  it('names a cancelled login and an unreachable provider', async () => {
    const browser = createBrowser()
    const callback = await startLogin(browser)
    callback.searchParams.delete('code')
    callback.searchParams.set('error', 'access_denied')
    expect(await finishLogin(browser, callback)).toContain('reason=denied')

    const second = await startLogin(browser)
    provider.reachable = false
    expect(await finishLogin(browser, second)).toContain('reason=unavailable')

    resetOidcClientCache()
    const response = await browser.request('/api/auth/login')
    expect(response.headers.get('location')).toBe('/login?reason=unavailable')
  })

  it('leaves an unreachable provider alone for a moment, then tries again', async () => {
    provider.reachable = false
    const browser = createBrowser()
    await browser.request('/api/auth/login')
    provider.reachable = true
    expect((await browser.request('/api/auth/login')).headers.get('location')).toContain('reason=unavailable')
    vi.setSystemTime(NOW + 11_000)
    expect((await browser.request('/api/auth/login')).headers.get('location')).toContain(`${TEST_ISSUER}/authorize`)
  })

  it('never logs codes, tokens or claims', async () => {
    provider.idToken = { groups: ['family'], email: 'someone@example.com' }
    const browser = createBrowser()
    await login(browser)
    provider.idToken = { groups: ['poe2_admins'], nonce: 'other-nonce' }
    const callback = await startLogin(browser)
    await finishLogin(browser, callback)
    const output = JSON.stringify(warn.mock.calls)
    expect(warn).toHaveBeenCalledTimes(2)
    for (const secret of ['someone@example.com', 'family', 'other-nonce', 'secret-access-token', 'client-secret-value', callback.searchParams.get('code')!]) {
      expect(output).not.toContain(secret)
    }
  })

  it('limits login attempts per client', async () => {
    const browser = createBrowser()
    for (let i = 0; i < 40; i++) await browser.request('/api/auth/login')
    const response = await browser.request('/api/auth/login')
    expect(response.status).toBe(429)
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0)
  })

  it('keeps the path prefix of the dashboard', async () => {
    runtime.oidc.redirectUrl = `${ORIGIN}/poe2/api/auth/callback`
    const browser = createBrowser()
    const callback = await startLogin(browser)
    callback.pathname = '/api/auth/callback'
    expect(await finishLogin(browser, callback)).toBe('/poe2/server-info?tab=alerts')
    expect(browser.setCookies.some(cookie => cookie.includes('Path=/poe2/api/auth'))).toBe(true)
  })
})

describe('users without admin rights', () => {
  beforeEach(() => {
    runtime.oidc.userGroup = 'poe2_users'
    provider.idToken = { name: 'Guest', groups: ['family', 'poe2_users'] }
  })

  it('may sign in, but get no admin access', async () => {
    const browser = createBrowser()
    expect(await login(browser)).toBe('/server-info?tab=alerts')
    expect(await readSession(browser)).toEqual({ method: 'oidc', role: 'user', name: 'Guest' })
    expect(await serverInfoStatus(browser)).toEqual([403, 403, 403])
    expect(await (await browser.request('/api/server-info')).json()).toMatchObject({ data: { code: 'adminRequired' } })
    expect(await (await browser.request('/test/user')).json()).toEqual({ subject: 'user-1', name: 'Guest', role: 'user' })
  })

  it('leaves admins their rights, also as members of both groups', async () => {
    provider.idToken = { groups: ['poe2_users', 'poe2_admins'] }
    const browser = createBrowser()
    await login(browser)
    expect((await readSession(browser)).role).toBe('admin')
    expect(await serverInfoStatus(browser)).toEqual([200, 200, 200])
    expect((await browser.request('/test/user')).status).toBe(200)
  })

  it('takes the role of the newest login', async () => {
    const browser = createBrowser()
    provider.idToken = { groups: ['poe2_admins'] }
    await login(browser)
    provider.idToken = { groups: ['poe2_users'] }
    await login(browser)
    expect(await serverInfoStatus(browser)).toEqual([403, 403, 403])
  })

  it('refuses visitors and people in neither group', async () => {
    expect((await createBrowser().request('/test/user')).status).toBe(401)
    provider.idToken = { groups: ['family'] }
    const browser = createBrowser()
    expect(await login(browser)).toBe('/login?reason=noAccess&returnTo=%2Fserver-info%3Ftab%3Dalerts')
    expect((await readSession(browser)).role).toBeNull()
  })

  it.each(['poe2_users', 'poe2_admins'])('end the session of %s when a new login shows that the group is gone', async (group) => {
    const browser = createBrowser()
    provider.idToken = { groups: [group] }
    await login(browser)
    expect((await readSession(browser)).role).not.toBeNull()
    provider.idToken = { groups: ['family'] }
    expect(await login(browser)).toContain('reason=noAccess')
    expect(browser.jar.has(SESSION_COOKIE)).toBe(false)
    expect((await readSession(browser)).role).toBeNull()
  })

  it('cannot sign in without a user group, and lose their session when it changes', async () => {
    const browser = createBrowser()
    await login(browser)
    for (const userGroup of ['', undefined, 'others']) {
      runtime.oidc.userGroup = userGroup
      expect((await readSession(browser)).role).toBeNull()
    }
    runtime.oidc.userGroup = ''
    provider.idToken = { groups: ['', 'poe2_users'] }
    expect(await login(createBrowser())).toContain('reason=forbidden')
  })
})

describe('admin session', () => {
  it('ends after the configured hours without being extended', async () => {
    const browser = createBrowser()
    await login(browser)
    vi.setSystemTime(NOW + 8 * 3_600_000 - 60_000)
    expect(await serverInfoStatus(browser)).toEqual([200, 200, 200])
    vi.setSystemTime(NOW + 8 * 3_600_000 + 60_000)
    expect(await serverInfoStatus(browser)).toEqual([401, 401, 401])
  })

  it('is not accepted after changes to the secret, the group or the client', async () => {
    const browser = createBrowser()
    await login(browser)
    for (const change of [{ sessionSecret: 'another-long-enough-session-secret-value' }, { adminGroup: 'others' }, { clientId: 'other-client' }]) {
      runtime.oidc = { ...oidcSettings(), ...change }
      expect(await serverInfoStatus(browser), JSON.stringify(Object.keys(change))).toEqual([401, 401, 401])
    }
    runtime.oidc = oidcSettings()
    expect(await serverInfoStatus(browser)).toEqual([200, 200, 200])
  })

  it('rejects manipulated cookies, the login cookie and session headers', async () => {
    const admin = createBrowser()
    await login(admin)
    const sealed = admin.jar.get(SESSION_COOKIE)!
    const visitor = createBrowser()
    await startLogin(visitor)
    const loginCookie = visitor.jar.get(LOGIN_COOKIE)!
    for (const value of [`${sealed.slice(0, -4)}AAAA`, 'nonsense', loginCookie]) {
      const browser = createBrowser()
      browser.jar.set(SESSION_COOKIE, value)
      expect(await serverInfoStatus(browser)).toEqual([401, 401, 401])
    }
    const viaHeader = await createBrowser().request('/api/server-info', { headers: { [`x-${SESSION_COOKIE}-session`]: sealed } })
    expect(viaHeader.status).toBe(401)
  })

  it('ends for everyone with a new generation, also for copied cookies; new logins work', async () => {
    const first = createBrowser()
    const second = createBrowser()
    await login(first)
    await login(second)
    await startNewSessionGeneration()
    expect(await serverInfoStatus(first)).toEqual([401, 401, 401])
    expect((await readSession(second)).role).toBeNull()
    // A clock that was set back must neither keep the old session alive nor lock out new ones.
    vi.setSystemTime(NOW - 3_600_000)
    expect(await serverInfoStatus(first)).toEqual([401, 401, 401])
    await login(first)
    expect(await serverInfoStatus(first)).toEqual([200, 200, 200])
    expect(await serverInfoStatus(second)).toEqual([401, 401, 401])
  })

  it('counts nobody as signed in while the database is not readable', async () => {
    const browser = createBrowser()
    await login(browser)
    generation.readable = false
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await serverInfoStatus(browser)).toEqual([401, 401, 401])
    expect((await readSession(browser)).role).toBeNull()
    expect(await login(createBrowser())).toContain('reason=failed')
    generation.readable = true
    expect(await serverInfoStatus(browser)).toEqual([200, 200, 200])
  })

  it('signs out only on requests from the dashboard itself', async () => {
    const browser = createBrowser()
    await login(browser)
    expect((await browser.request('/api/auth/logout', { method: 'POST' })).status).toBe(403)
    expect((await browser.request('/api/auth/logout', { method: 'POST', headers: { origin: 'https://evil.example.test' } })).status).toBe(403)
    expect((await readSession(browser)).role).toBe('admin')
    expect((await browser.request('/api/auth/logout', { method: 'POST', headers: { origin: ORIGIN } })).status).toBe(200)
    expect((await readSession(browser)).role).toBeNull()
  })
})

describe('server info access', () => {
  it('stays open for everyone by default', async () => {
    runtime.oidc = {}
    runtime.serverInfo.access = 'public'
    expect(await serverInfoStatus(createBrowser())).toEqual([200, 200, 200])
    runtime.serverInfo.access = undefined
    expect(await serverInfoStatus(createBrowser())).toEqual([200, 200, 200])
  })

  it('locks everyone out when the login is missing or incomplete', async () => {
    const browser = createBrowser()
    await login(browser)
    for (const oidc of [{}, { ...oidcSettings(), adminGroup: '' }, { ...oidcSettings(), sessionSecret: 'short' }]) {
      runtime.oidc = oidc
      expect(await serverInfoStatus(browser)).toEqual([503, 503, 503])
      expect(await readSession(browser)).toEqual({ method: null, role: null, name: null })
      expect((await browser.request('/api/auth/login')).status).toBe(404)
      expect((await browser.request('/api/auth/callback?code=x&state=y')).status).toBe(404)
      expect((await browser.request('/api/auth/logout', { method: 'POST', headers: { origin: ORIGIN } })).status).toBe(404)
    }
  })

  it('treats an unknown access value as admin only', async () => {
    runtime.serverInfo.access = 'admins'
    expect(await serverInfoStatus(createBrowser())).toEqual([401, 401, 401])
  })

  it('stays off for admins too when the server info is disabled', async () => {
    const browser = createBrowser()
    await login(browser)
    runtime.serverInfo.enabled = false
    expect(await serverInfoStatus(browser)).toEqual([404, 404, 404])
  })
})
