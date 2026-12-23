import { describe, expect, it } from 'vitest'
import { canOpenServerInfo, isLoginRequiredError, parseLoginFailure } from '~/utils/adminAccess'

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
})
