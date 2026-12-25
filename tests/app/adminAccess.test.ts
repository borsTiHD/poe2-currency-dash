import { describe, expect, it } from 'vitest'
import { canOpenServerInfo, isLoginRequiredError, parseLoginFailure, readAdminError } from '~/utils/adminAccess'

describe('admin access', () => {
  it('shows the server info links only to those who can open the page', () => {
    const visitor = { admin: false }
    const admin = { admin: true }
    expect(canOpenServerInfo({ serverInfoEnabled: true, serverInfoAccess: 'public' }, visitor)).toBe(true)
    expect(canOpenServerInfo({ serverInfoEnabled: true, serverInfoAccess: 'admin' }, visitor)).toBe(false)
    expect(canOpenServerInfo({ serverInfoEnabled: true, serverInfoAccess: 'admin' }, admin)).toBe(true)
    expect(canOpenServerInfo({ serverInfoEnabled: false, serverInfoAccess: 'public' }, admin)).toBe(false)
  })

  it('only knows its own failure reasons', () => {
    expect(parseLoginFailure('forbidden')).toBe('forbidden')
    for (const value of ['other', undefined, ['forbidden'], '<b>']) expect(parseLoginFailure(value)).toBeNull()
  })

  it('tells an ended login from other errors', () => {
    expect(isLoginRequiredError({ statusCode: 401 })).toBe(true)
    for (const error of [null, undefined, { statusCode: 503 }, new Error('x')]) expect(isLoginRequiredError(error)).toBe(false)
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
})
