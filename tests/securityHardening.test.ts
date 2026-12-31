import { describe, expect, it } from 'vitest'
import { installNitroGlobals } from './helpers/nitro'

installNitroGlobals({})

const { buildSecurityHeaders, resolveFrameAncestors } = await import('~~/server/utils/securityHeaders')
const { hideConfigFolders, redactDiagnosticErrors, redactErrorText } = await import('~~/server/utils/diagnosticRedaction')

describe('security headers', () => {
  it('defaults to same-origin framing and quotes keywords', () => {
    expect(resolveFrameAncestors(undefined)).toBe('\'self\'')
    expect(resolveFrameAncestors('')).toBe('\'self\'')
    expect(resolveFrameAncestors('none')).toBe('\'none\'')
    expect(resolveFrameAncestors('self https://home.example.com')).toBe('\'self\' https://home.example.com')
    expect(resolveFrameAncestors('*')).toBeNull()
  })

  it('falls back to self for values that could inject other directives', () => {
    expect(resolveFrameAncestors('https://ok.example; script-src *')).toBe('\'self\'')
    expect(resolveFrameAncestors('https://a.example;')).toBe('\'self\'')
    expect(resolveFrameAncestors('"bad"')).toBe('\'self\'')
  })

  it('builds the header set', () => {
    expect(buildSecurityHeaders('\'self\'')).toMatchObject({
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'base-uri \'self\'; object-src \'none\'; frame-ancestors \'self\'',
      'X-Frame-Options': 'SAMEORIGIN'
    })
    expect(buildSecurityHeaders('\'none\'')['X-Frame-Options']).toBe('DENY')
    const open = buildSecurityHeaders(null)
    expect(open['Content-Security-Policy']).toBe('base-uri \'self\'; object-src \'none\'')
    expect(open['X-Frame-Options']).toBeUndefined()
  })
})

describe('diagnostic error redaction', () => {
  it('keeps only the file name of config paths', () => {
    expect(hideConfigFolders({ trackedItems: { configPath: '/home/me/data/tracked-items.json', items: [] }, runs: [{ details: { configPath: '/data/a.json', path: 'x' } }] }))
      .toEqual({ trackedItems: { configPath: 'tracked-items.json', items: [] }, runs: [{ details: { configPath: 'a.json', path: 'x' } }] })
  })

  it('removes credentials, secrets and query strings and caps the length', () => {
    expect(redactErrorText('connect to postgres://poe2:hunter2@db:5432/poe2 failed')).toBe('connect to postgres://***@db:5432/poe2 failed')
    expect(redactErrorText('bad password=hunter2 and token: abc')).toBe('bad password=*** and token: ***')
    expect(redactErrorText('GET https://poe.ninja/api?league=Rise&type=Currency\nfailed')).toBe('GET https://poe.ninja/api?… failed')
    expect(redactErrorText('x'.repeat(500))).toHaveLength(300)
  })

  it('redacts nested error fields only', () => {
    const input = {
      exchange: { status: 'error', error: 'token=abc', results: [{ league: 'token=keep', error: 'password=1' }] },
      retryQueue: { exchange: [{ lastError: 'api_key=zzz' }] }
    }
    expect(redactDiagnosticErrors(input)).toEqual({
      exchange: { status: 'error', error: 'token=***', results: [{ league: 'token=keep', error: 'password=***' }] },
      retryQueue: { exchange: [{ lastError: 'api_key=***' }] }
    })
  })
})
