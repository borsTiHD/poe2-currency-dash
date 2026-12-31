import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveServerInfoEnabled } from '~~/server/utils/serverInfoConfig'
import { clientNetwork, pickClientAddress, resolveTrustedProxyHops, resolveTrustProxy } from '~~/server/utils/trustProxy'
import { createRateLimiter } from '~~/server/utils/rateLimit'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveAppUserAgent, resolveContactStatus, warnAboutContact, warnAboutRemovedSettings } from '~~/server/utils/userAgent'
import { APP_REPOSITORY_URL, parseContact } from '~~/shared/utils/userAgent'
import packageInfo from '~~/package.json'

const globals = globalThis as unknown as Record<string, unknown>
const originalRuntime = globals.useRuntimeConfig

function setRuntime(runtime: Record<string, unknown>) {
  globals.useRuntimeConfig = () => runtime
}

afterEach(() => {
  globals.useRuntimeConfig = originalRuntime
})

describe('server flags', () => {
  it('enables server info by default and honours false-like values', () => {
    setRuntime({})
    expect(resolveServerInfoEnabled()).toBe(true)
    setRuntime({ serverInfo: { enabled: 'false' } })
    expect(resolveServerInfoEnabled()).toBe(false)
    setRuntime({ serverInfo: { enabled: false } })
    expect(resolveServerInfoEnabled()).toBe(false)
  })

  it('trusts proxy headers only when explicitly enabled', () => {
    setRuntime({})
    expect(resolveTrustProxy()).toBe(false)
    setRuntime({ trustProxy: 'true' })
    expect(resolveTrustProxy()).toBe(true)
    expect(resolveTrustedProxyHops()).toBe(1)
    setRuntime({ trustProxy: '2' })
    expect(resolveTrustedProxyHops()).toBe(2)
    setRuntime({ trustProxy: 'false' })
    expect(resolveTrustedProxyHops()).toBe(0)
    setRuntime({ trustProxy: 'nonsense' })
    expect(resolveTrustedProxyHops()).toBe(0)
    setRuntime({ trustProxy: 99 })
    expect(resolveTrustedProxyHops()).toBe(10)
  })

  it('takes the client address from the trusted end of X-Forwarded-For', () => {
    expect(pickClientAddress('1.1.1.1', '10.0.0.1', 0)).toBe('10.0.0.1')
    expect(pickClientAddress(undefined, '10.0.0.1', 1)).toBe('10.0.0.1')
    expect(pickClientAddress('spoofed, 2.2.2.2', '10.0.0.1', 1)).toBe('2.2.2.2')
    expect(pickClientAddress('spoofed, 3.3.3.3, 172.16.0.1', '10.0.0.1', 2)).toBe('3.3.3.3')
    expect(pickClientAddress('4.4.4.4', '10.0.0.1', 3)).toBe('4.4.4.4')
  })

  it('counts an IPv6 connection by its /64 network and keeps local addresses apart', () => {
    expect(clientNetwork('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2::/64')
    expect(clientNetwork('2001:0DB8:0001:0002:ffff::1')).toBe('2001:db8:1:2::/64')
    expect(clientNetwork('2001:db8::1')).toBe('2001:db8:0:0::/64')
    expect(clientNetwork('2001:db8:1::5:6:7:8')).toBe('2001:db8:1:0::/64')
    expect(clientNetwork('::ffff:192.168.0.7')).toBe('192.168.0.7')
    for (const address of ['::1', 'fd00::12', 'fe80::1', '203.0.113.9', 'unknown']) expect(clientNetwork(address)).toBe(address)
    expect(clientNetwork('fe80::1%eth0')).toBe('fe80::1')
  })

  it('limits hits per key and window with a bounded key map', () => {
    const limiter = createRateLimiter({ max: 2, windowMs: 1000, maxKeys: 3 })
    expect(limiter.hit('a', 0).ok).toBe(true)
    expect(limiter.hit('a', 10).ok).toBe(true)
    expect(limiter.hit('a', 20)).toEqual({ ok: false, retryAfterMs: 980 })
    limiter.charge('unknown', 5)
    expect(limiter.size()).toBe(1)
    expect(limiter.hit('a', 1000).ok).toBe(true)
    for (const key of ['b', 'c', 'd', 'e']) limiter.hit(key, 1100)
    expect(limiter.size()).toBeLessThanOrEqual(3)
  })

  it('builds one user agent with the repository and an optional contact', () => {
    const base = 'self-hosted dashboard; +https://github.com/borsTiHD/poe2-currency-dash'
    setRuntime({ public: { appVersion: '1.2.3' }, contact: '  me@example.com ' })
    expect(resolveAppUserAgent()).toBe(`poe2-currency-dash/1.2.3 (${base}; contact: me@example.com)`)
    expect(resolveAppUserAgent({ contact: false })).toBe(`poe2-currency-dash/1.2.3 (${base})`)
    setRuntime({ public: {} })
    expect(resolveAppUserAgent()).toBe(`poe2-currency-dash/0.0.0 (${base})`)
    expect(`git+${APP_REPOSITORY_URL}.git`).toBe(packageInfo.repository.url)
  })

  it('never sends an invalid contact', () => {
    for (const contact of ['a\nb', 'a\r\nX-Evil: 1', 'me (home)', 'back\\slash', 'Jürgen', 'x'.repeat(101)]) {
      setRuntime({ public: { appVersion: '1.2.3' }, contact })
      expect(resolveContactStatus(), contact).toBe('invalid')
      expect(resolveAppUserAgent()).not.toContain('contact')
    }
    expect(parseContact(12345)).toEqual({ status: 'set', contact: '12345' })
    expect(parseContact('  ')).toEqual({ status: 'missing', contact: null })
  })

  it('names removed settings of the server side price check', () => {
    const warn = vi.spyOn(serverLog, 'warn').mockImplementation(() => {})
    warnAboutRemovedSettings()
    expect(warn).not.toHaveBeenCalled()
    process.env.NUXT_TRADE_SEARCH_MAX_PER_MINUTE = '5'
    warnAboutRemovedSettings()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('POE2_TRADE_SEARCH_MAX_PER_MINUTE'))
    delete process.env.NUXT_TRADE_SEARCH_MAX_PER_MINUTE
    warn.mockRestore()
  })

  it('warns about a missing contact and the old variable without logging values', () => {
    const warn = vi.spyOn(serverLog, 'warn').mockImplementation(() => {})
    process.env.NUXT_TRADE_USER_AGENT = 'secret@example.com'
    setRuntime({ public: {} })
    warnAboutContact()
    expect(warn.mock.calls.map(call => String(call[0]))).toEqual([expect.stringContaining('POE2_TRADE_USER_AGENT'), expect.stringContaining('POE2_CONTACT is not set')])
    delete process.env.NUXT_TRADE_USER_AGENT
    warn.mockClear()
    setRuntime({ public: {}, contact: 'bad (value)' })
    warnAboutContact()
    setRuntime({ public: {}, contact: 'me@example.com' })
    warnAboutContact()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]![0])).not.toContain('bad')
    warn.mockRestore()
  })
})
