import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { sanitizeReturnTo } from '~~/shared/utils/returnTo'
import { warnAboutLogin } from '~~/server/utils/loginConfig'
import { resolveOidcState, type OidcConfig } from '~~/server/utils/oidcConfig'
import { resolveServerInfoAccess, warnAboutServerInfoAccess } from '~~/server/utils/serverInfoConfig'
import { serverLog } from '~~/server/utils/serverLog'

const globals = globalThis as unknown as Record<string, unknown>
const originalRuntime = globals.useRuntimeConfig
const complete = {
  issuer: 'https://id.example.com',
  clientId: 'client',
  clientSecret: 'client-secret-value',
  redirectUrl: 'https://poe2.example.com/api/auth/callback',
  adminGroup: 'poe2_admins',
  sessionSecret: 'x'.repeat(32)
}
let runtime: Record<string, unknown>

function problems(oidc: Record<string, unknown>): string[] {
  runtime = { oidc: { ...complete, ...oidc } }
  const state = resolveOidcState()
  return state.status === 'incomplete' ? state.problems : []
}

function ready(oidc: Record<string, unknown> = {}): OidcConfig {
  runtime = { oidc: { ...complete, ...oidc } }
  const state = resolveOidcState()
  if (state.status !== 'ready') throw new Error(JSON.stringify(state))
  return state.config
}

beforeEach(() => {
  runtime = {}
  globals.useRuntimeConfig = () => runtime
})

afterAll(() => {
  globals.useRuntimeConfig = originalRuntime
})

describe('resolveOidcState', () => {
  it('is off without settings, also with the defaults of the optional ones', () => {
    expect(resolveOidcState()).toEqual({ status: 'off' })
    runtime = { oidc: { issuer: '', clientId: '', scopes: 'openid profile groups', groupsClaim: 'groups', sessionHours: 8 } }
    expect(resolveOidcState()).toEqual({ status: 'off' })
  })

  it('fills in defaults and derives origin, path prefix and cookie security from the callback URL', () => {
    expect(ready()).toMatchObject({ origin: 'https://poe2.example.com', basePath: '', secureCookies: true, scopes: 'openid profile groups', groupsClaim: 'groups', sessionSeconds: 8 * 3600 })
    expect(ready({ redirectUrl: 'https://example.com/poe2/api/auth/callback' }).basePath).toBe('/poe2')
    expect(ready({ redirectUrl: 'http://localhost:3000/api/auth/callback' })).toMatchObject({ origin: 'http://localhost:3000', secureCookies: false })
    expect(ready({ sessionHours: '2' }).sessionSeconds).toBe(7200)
  })

  it('names every missing variable', () => {
    runtime = { oidc: { issuer: complete.issuer } }
    expect(resolveOidcState()).toEqual({
      status: 'incomplete',
      problems: ['CLIENT_ID', 'CLIENT_SECRET', 'REDIRECT_URL', 'ADMIN_GROUP', 'SESSION_SECRET'].map(name => `POE2_OIDC_${name} is not set`)
    })
  })

  it.each([
    [{ issuer: 'http://id.example.com' }, 'POE2_OIDC_ISSUER'],
    [{ issuer: 'id.example.com' }, 'POE2_OIDC_ISSUER'],
    [{ redirectUrl: 'http://poe2.example.com/api/auth/callback' }, 'POE2_OIDC_REDIRECT_URL'],
    [{ redirectUrl: 'https://poe2.example.com/' }, 'POE2_OIDC_REDIRECT_URL'],
    [{ redirectUrl: 'https://poe2.example.com/api/auth/callback/' }, 'POE2_OIDC_REDIRECT_URL'],
    [{ sessionSecret: 'too-short' }, 'POE2_OIDC_SESSION_SECRET'],
    [{ scopes: 'profile groups' }, 'POE2_OIDC_SCOPES'],
    // Nitro parses such values before the app sees them.
    [{ clientSecret: 12345 }, 'POE2_OIDC_CLIENT_SECRET'],
    [{ sessionSecret: 1e40 }, 'POE2_OIDC_SESSION_SECRET'],
    [{ adminGroup: true }, 'POE2_OIDC_ADMIN_GROUP'],
    [{ userGroup: 123 }, 'POE2_OIDC_USER_GROUP']
  ])('rejects %o', (change, variable) => {
    expect(problems(change)).toEqual([expect.stringContaining(variable)])
  })

  it('warns about an incomplete configuration without any value', () => {
    const warn = vi.spyOn(serverLog, 'warn').mockImplementation(() => {})
    ready()
    warnAboutLogin()
    expect(warn).not.toHaveBeenCalled()
    runtime = { oidc: { ...complete, issuer: 'http://id.example.com', sessionSecret: 'my-short-secret' } }
    warnAboutLogin()
    const text = JSON.stringify(warn.mock.calls)
    expect(text).toContain('POE2_OIDC_SESSION_SECRET')
    for (const value of ['id.example.com', 'my-short-secret', complete.clientSecret]) expect(text).not.toContain(value)
  })
})

describe('server info access', () => {
  it('is public by default and falls back to admin for unknown values', () => {
    expect(resolveServerInfoAccess()).toBe('public')
    for (const [access, expected] of [['', 'public'], ['Public ', 'public'], ['ADMIN', 'admin'], ['admins', 'admin'], [false, 'admin']] as const) {
      runtime = { serverInfo: { access } }
      expect(resolveServerInfoAccess()).toBe(expected)
    }
  })

  it('warns when nobody can open the page', () => {
    const warn = vi.spyOn(serverLog, 'warn').mockImplementation(() => {})
    runtime = { serverInfo: { access: 'public' } }
    warnAboutServerInfoAccess()
    runtime = { serverInfo: { access: 'admin' }, oidc: complete }
    warnAboutServerInfoAccess()
    expect(warn).not.toHaveBeenCalled()
    runtime = { serverInfo: { access: 'admin' } }
    warnAboutServerInfoAccess()
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe('sanitizeReturnTo', () => {
  it.each(['/', '/server-info', '/server-info?tab=alerts', '/currency/divine?league=A%20B#chart', '/login-help'])('keeps %s', (value) => {
    expect(sanitizeReturnTo(value)).toBe(value)
  })

  it.each([
    undefined, null, 5, ['/market'], '', 'market', 'https://evil.example', '//evil.example', '/\\evil.example', '\\\\evil.example', '/\t/evil.example',
    '/.//evil.example', '/x/..//evil.example', 'javascript:alert(1)', '/api/auth/login', '/API/server-info', '/x/../api/auth/logout', '/login', '/login?returnTo=/login', `/${'a'.repeat(600)}`
  ])('replaces %j', (value) => {
    expect(sanitizeReturnTo(value)).toBe('/')
  })
})
