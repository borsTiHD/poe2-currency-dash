import { afterEach, describe, expect, it } from 'vitest'
import { resolveServerInfoEnabled } from '~~/server/utils/serverInfoConfig'
import { pickClientAddress, resolveTrustedProxyHops, resolveTrustProxy } from '~~/server/utils/trustProxy'
import { createRateLimiter } from '~~/server/utils/rateLimit'
import { resolveAppUserAgent } from '~~/server/utils/userAgent'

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

  it('limits hits per key and window with a bounded key map', () => {
    const limiter = createRateLimiter({ max: 2, windowMs: 1000, maxKeys: 3 })
    expect(limiter.hit('a', 0).ok).toBe(true)
    expect(limiter.hit('a', 10).ok).toBe(true)
    expect(limiter.hit('a', 20)).toEqual({ ok: false, retryAfterMs: 980 })
    expect(limiter.hit('a', 1000).ok).toBe(true)
    for (const key of ['b', 'c', 'd', 'e']) limiter.hit(key, 1100)
    expect(limiter.size()).toBeLessThanOrEqual(3)
  })

  it('builds the upstream user agent from the app version', () => {
    setRuntime({ public: { appVersion: '1.2.3' } })
    expect(resolveAppUserAgent()).toBe('poe2-currency-dash/1.2.3 (self-hosted dashboard)')
    setRuntime({ public: {} })
    expect(resolveAppUserAgent()).toBe('poe2-currency-dash/0.0.0 (self-hosted dashboard)')
  })
})
