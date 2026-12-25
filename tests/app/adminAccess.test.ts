import { describe, expect, it } from 'vitest'
import { adminLoginRoute, canOpenServerInfo, isLoginRequiredError, parseLoginFailure, readAdminError, readPasswordFailure, skipsLoginPage } from '~/utils/adminAccess'

describe('admin access', () => {
  it('shows the server info links only to those who can open the page', () => {
    const visitor = { role: null }
    const user = { role: 'user' as const }
    const admin = { role: 'admin' as const }
    expect(canOpenServerInfo({ serverInfoEnabled: true, serverInfoAccess: 'public' }, visitor)).toBe(true)
    expect(canOpenServerInfo({ serverInfoEnabled: true, serverInfoAccess: 'admin' }, visitor)).toBe(false)
    expect(canOpenServerInfo({ serverInfoEnabled: true, serverInfoAccess: 'admin' }, user)).toBe(false)
    expect(canOpenServerInfo({ serverInfoEnabled: true, serverInfoAccess: 'admin' }, admin)).toBe(true)
    expect(canOpenServerInfo({ serverInfoEnabled: false, serverInfoAccess: 'public' }, admin)).toBe(false)
  })

  it('explains missing rights on the login page instead of sending users back and forth', () => {
    expect(adminLoginRoute({ role: null }, '/admin')).toEqual({ path: '/login', query: { returnTo: '/admin' } })
    const { query } = adminLoginRoute({ role: 'user' }, '/admin')
    expect(query).toEqual({ returnTo: '/admin', reason: 'forbidden' })
    expect(skipsLoginPage({ role: 'user' }, query.reason)).toBe(false)
    expect(skipsLoginPage({ role: 'user' }, 'failed')).toBe(false)
    expect(skipsLoginPage({ role: 'user' }, undefined)).toBe(true)
    expect(skipsLoginPage({ role: 'admin' }, 'forbidden')).toBe(true)
    expect(skipsLoginPage({ role: null }, undefined)).toBe(false)
  })

  it('only knows its own failure reasons', () => {
    expect(parseLoginFailure('forbidden')).toBe('forbidden')
    for (const value of ['other', undefined, ['forbidden'], '<b>']) expect(parseLoginFailure(value)).toBeNull()
  })

  it('tells an ended login from other errors', () => {
    expect(isLoginRequiredError({ statusCode: 401 })).toBe(true)
    expect(isLoginRequiredError({ statusCode: 403, data: { statusCode: 403, data: { code: 'adminRequired' } } })).toBe(true)
    for (const error of [null, undefined, { statusCode: 403 }, { statusCode: 503 }, new Error('x')]) expect(isLoginRequiredError(error)).toBe(false)
  })

  it('reads the reason of a refused change', () => {
    const refused = (statusCode: number, data?: unknown) => readAdminError({ statusCode, data: { statusCode, data } })
    expect(refused(422, { code: 'validation', errors: { id: 'taken' } })).toEqual({ failure: 'validation', errors: { id: 'taken' } })
    expect(refused(409, { code: 'conflict' })).toEqual({ failure: 'conflict', errors: {} })
    expect(refused(401).failure).toBe('login')
    expect(refused(404).failure).toBe('gone')
    expect(refused(500, { code: 'other' }).failure).toBe('failed')
    expect(readAdminError(new TypeError('offline')).failure).toBe('failed')
  })

  it('reads the reason of a refused password login', () => {
    const refused = (statusCode: number, code?: string) => readPasswordFailure({ statusCode, data: { statusCode, data: { code } } })
    for (const [status, code] of [[401, 'wrong'], [429, 'tooMany'], [403, 'insecure']] as const) expect(refused(status, code)).toBe(code)
    expect(refused(403)).toBe('origin')
    expect(refused(500)).toBe('failed')
    expect(readPasswordFailure(new TypeError('offline'))).toBe('failed')
  })
})
