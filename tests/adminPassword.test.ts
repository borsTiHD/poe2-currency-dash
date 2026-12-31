import * as h3 from 'h3'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthSessionResponse } from '~~/shared/types/poe'
import { allowsPasswordLogin, isPrivateHost } from '~~/shared/utils/privateHost'
import { createTestBrowser, type TestBrowser } from './helpers/browser'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const PASSWORD = 'correct horse battery'
const LAN = 'http://192.168.2.5:3000'
const NOW = Date.UTC(2026, 11, 25, 12, 0, 0)
const db = useTempDatabase('admin-password')
const runtime = {
  app: { baseURL: '/' },
  serverLogLevel: 'warn',
  serverInfo: { access: 'admin' },
  trustProxy: true,
  admin: { password: PASSWORD as unknown, sessionHours: 168 as unknown },
  oidc: {} as Record<string, unknown>
}
installNitroGlobals(runtime)
Object.assign(globalThis, h3)

const { passwordClientLimiter, passwordServerLimiter } = await import('~~/server/utils/adminPassword')
const { SESSION_COOKIE } = await import('~~/server/utils/authSession')
const { startNewSessionGeneration } = await import('~~/server/utils/authSessionGeneration')
const { resolveLoginState, warnAboutLogin } = await import('~~/server/utils/loginConfig')
const { assertAdminRead, assertAdminWrite } = await import('~~/server/utils/adminRequest')

const router = h3.createRouter()
  .post('/api/auth/password', (await import('~~/server/api/auth/password.post')).default)
  .post('/api/auth/logout', (await import('~~/server/api/auth/logout.post')).default)
  .get('/api/auth/login', (await import('~~/server/api/auth/login.get')).default)
  .get('/api/auth/callback', (await import('~~/server/api/auth/callback.get')).default)
  .get('/api/auth/session', (await import('~~/server/api/auth/session.get')).default)
  .get('/test/admin', h3.defineEventHandler(async (event) => {
    await assertAdminRead(event)
    return 'ok'
  }))
  .post('/test/admin', h3.defineEventHandler(async (event) => {
    await assertAdminWrite(event)
    return 'ok'
  }))
const app = h3.createApp({ onError: () => {} })
app.use(router)
const handle = h3.toWebHandler(app)

let warn: ReturnType<typeof vi.spyOn>

interface LoginOptions {
  origin?: string
  host?: string
  ip?: string
  headers?: Record<string, string>
}

async function login(browser: TestBrowser, password: unknown = PASSWORD, { origin = LAN, host, ip = '10.0.0.9', headers }: LoginOptions = {}): Promise<Response> {
  return await browser.request('/api/auth/password', {
    method: 'POST',
    headers: { origin, 'host': host ?? new URL(origin).host, 'x-forwarded-for': ip, 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ password })
  })
}

async function failureCode(response: Response): Promise<string | undefined> {
  return (await response.json() as { data?: { code?: string } }).data?.code
}

const createBrowser = () => createTestBrowser(handle)
const adminStatus = async (browser: TestBrowser) => (await browser.request('/test/admin')).status
const readSession = async (browser: TestBrowser) => await (await browser.request('/api/auth/session')).json() as AuthSessionResponse

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  runtime.admin = { password: PASSWORD, sessionHours: 168 }
  runtime.oidc = {}
  passwordClientLimiter.reset()
  passwordServerLimiter.reset()
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterAll(() => {
  vi.useRealTimers()
  db.cleanup()
})

describe('password login', () => {
  it('signs the admin in without an OIDC provider', async () => {
    const browser = createBrowser()
    expect(await readSession(browser)).toEqual({ method: 'password', role: null, name: null })
    expect(await adminStatus(browser)).toBe(401)
    const response = await login(browser)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await readSession(browser)).toEqual({ method: 'password', role: 'admin', name: null })
    expect(await adminStatus(browser)).toBe(200)
  })

  it('sets a protected cookie, marked as secure with https', async () => {
    const browser = createBrowser()
    await login(browser)
    expect(browser.setCookies[0]).toMatch(/HttpOnly/i)
    expect(browser.setCookies[0]).toMatch(/SameSite=Lax/i)
    expect(browser.setCookies[0]).toMatch(/Max-Age=604800/i)
    expect(browser.setCookies[0]).not.toMatch(/Secure/i)
    expect(browser.setCookies[0]).not.toContain(PASSWORD)
    await login(browser, PASSWORD, { origin: 'https://poe2.example.com' })
    expect(browser.setCookies[1]).toMatch(/Secure/i)
  })

  it('refuses wrong passwords without logging them', async () => {
    const browser = createBrowser()
    for (const password of ['', 'wrong password!', `${PASSWORD} `, PASSWORD.toUpperCase(), 5, null, [PASSWORD], { length: 21 }]) {
      const response = await login(browser, password)
      expect(response.status).toBe(401)
      expect(await failureCode(response)).toBe('wrong')
    }
    expect(browser.setCookies).toEqual([])
    expect(warn).toHaveBeenCalledTimes(8)
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/wrong password!|horse/i)
  })

  it('limits attempts per client, also for the correct password', async () => {
    const browser = createBrowser()
    for (let i = 0; i < 10; i++) expect((await login(browser, 'wrong')).status).toBe(401)
    const blocked = await login(browser)
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(await failureCode(blocked)).toBe('tooMany')
    expect((await login(browser, PASSWORD, { ip: '10.0.0.10' })).status).toBe(200)
    vi.setSystemTime(NOW + 5 * 60_000)
    expect((await login(browser)).status).toBe(200)
  })

  it('counts requests with an unusable body as attempts', async () => {
    const browser = createBrowser()
    for (let i = 0; i < 10; i++) expect((await login(browser, 'x'.repeat(3000))).status).toBe(413)
    expect((await login(browser)).status).toBe(429)
  })

  it('limits attempts of many clients together', async () => {
    const browser = createBrowser()
    for (let i = 0; i < 100; i++) expect((await login(browser, 'wrong', { ip: `10.0.1.${i}` })).status).toBe(401)
    expect((await login(browser, PASSWORD, { ip: '10.0.2.1' })).status).toBe(429)
  })

  it('accepts no password without https on public addresses', async () => {
    const browser = createBrowser()
    const response = await login(browser, PASSWORD, { origin: 'http://poe2.example.com' })
    expect(response.status).toBe(403)
    expect(await failureCode(response)).toBe('insecure')
    for (const origin of ['http://localhost:3000', 'http://nas:3000', 'https://poe2.example.com']) {
      expect((await login(createBrowser(), PASSWORD, { origin })).status, origin).toBe(200)
    }
  })

  it('refuses requests from other sites and other content types', async () => {
    const browser = createBrowser()
    for (const origin of ['https://evil.example', 'null', '', 'http://192.168.2.5:3001']) {
      expect((await login(browser, PASSWORD, { origin, host: '192.168.2.5:3000' })).status, origin).toBe(403)
    }
    expect((await login(browser, PASSWORD, { headers: { 'content-type': 'text/plain' } })).status).toBe(415)
    expect((await login(browser, 'x'.repeat(3000))).status).toBe(413)
    expect(browser.setCookies).toEqual([])
  })

  it('checks the origin of changes against the address of the request', async () => {
    const browser = createBrowser()
    await login(browser)
    const write = async (origin: string) => (await browser.request('/test/admin', { method: 'POST', headers: { origin, host: '192.168.2.5:3000' } })).status
    expect(await write(LAN)).toBe(200)
    expect(await write('https://evil.example')).toBe(403)
    expect(await write('')).toBe(403)
  })

  it('ends the session on request, after the configured time and with a new password', async () => {
    const browser = createBrowser()
    await login(browser)
    await browser.request('/api/auth/logout', { method: 'POST', headers: { origin: LAN, host: '192.168.2.5:3000' } })
    expect(browser.jar.has(SESSION_COOKIE)).toBe(false)

    await login(browser)
    runtime.admin.password = 'another long password'
    expect(await adminStatus(browser)).toBe(401)
    runtime.admin.password = PASSWORD
    expect(await adminStatus(browser)).toBe(200)
    vi.setSystemTime(NOW + 168 * 3_600_000 + 60_000)
    expect(await adminStatus(browser)).toBe(401)

    await login(browser)
    expect(await adminStatus(browser)).toBe(200)
    await startNewSessionGeneration()
    expect(await adminStatus(browser)).toBe(401)
  })
})

describe('choice of the login', () => {
  it('stays off without a usable password', async () => {
    for (const password of ['', undefined, 'too-short', 123456789012, true]) {
      runtime.admin.password = password
      const browser = createBrowser()
      expect((await login(browser, password)).status, String(password)).toBe(404)
      expect(await adminStatus(browser)).toBe(503)
      expect((await readSession(browser)).method).toBeNull()
    }
  })

  it('ignores the password with any OIDC setting, also while OIDC is incomplete', async () => {
    const browser = createBrowser()
    await login(browser)
    runtime.oidc = { issuer: 'https://id.example.com' }
    expect((await login(createBrowser())).status).toBe(404)
    expect(await adminStatus(browser)).toBe(503)
    runtime.oidc = {
      issuer: 'https://id.example.com', clientId: 'client', clientSecret: 'secret-value', adminGroup: 'admins',
      redirectUrl: 'https://poe2.example.com/api/auth/callback', sessionSecret: 'x'.repeat(32)
    }
    expect(resolveLoginState()).toMatchObject({ status: 'ready', method: 'oidc' })
    expect((await login(createBrowser())).status).toBe(404)
    expect(await adminStatus(browser)).toBe(401)
  })

  it('offers no OIDC routes with a password', async () => {
    const browser = createBrowser()
    expect((await browser.request('/api/auth/login')).status).toBe(404)
    expect((await browser.request('/api/auth/callback?code=x&state=y')).status).toBe(404)
  })

  it('warns at start about the weaker protection, an unusable and an ignored password, never with its value', () => {
    const messages = (change: () => void) => {
      warn.mockClear()
      change()
      warnAboutLogin()
      return warn.mock.calls.map((call: unknown[]) => String(call[0]))
    }
    expect(messages(() => {})).toEqual([expect.stringContaining('only protected by POE2_ADMIN_PASSWORD')])
    const short = messages(() => runtime.admin.password = 'my-secret')
    expect(short).toEqual([expect.stringContaining('at least 12 characters')])
    expect(short.join()).not.toContain('my-secret')
    runtime.admin.password = PASSWORD
    expect(messages(() => runtime.oidc = { issuer: 'https://id.example.com' }).at(-1)).toContain('POE2_ADMIN_PASSWORD is ignored')
    runtime.oidc = {}
    expect(messages(() => runtime.admin.password = '')).toEqual([])
  })
})

describe('private addresses', () => {
  it.each(['localhost', 'app.localhost', '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.9.9', '192.168.2.5', '100.74.1.2', '169.254.1.1', '[::1]', '[fd12:3456::1]', '[fe80::1]', 'nas', 'NAS.local', 'pi.home.arpa'])('accepts %s', (host) => {
    expect(isPrivateHost(host)).toBe(true)
  })

  it.each(['', 'example.com', 'localhost.example.com', '8.8.8.8', '172.32.0.1', '192.169.0.1', '100.128.0.1', '10.0.0.1.example.com', '[2001:db8::1]', '[::ffff:808:808]', 'fd12.example.com', 'local.example.com'])('refuses %j', (host) => {
    expect(isPrivateHost(host)).toBe(false)
  })

  it('needs https everywhere else', () => {
    const allowed = (url: string) => allowsPasswordLogin(new URL(url))
    expect(allowed('https://example.com')).toBe(true)
    expect(allowed('http://example.com')).toBe(false)
    expect(allowed('http://localhost:3000')).toBe(true)
    // Other notations of the same address are normalized by `URL`.
    expect(allowed('http://2130706433')).toBe(true)
    expect(allowed('ftp://localhost')).toBe(false)
  })
})
