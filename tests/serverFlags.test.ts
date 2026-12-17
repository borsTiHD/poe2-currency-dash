import { afterEach, describe, expect, it } from 'vitest'
import { resolveServerInfoEnabled } from '~~/server/utils/serverInfoConfig'
import { resolveTrustProxy } from '~~/server/utils/trustProxy'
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
  })

  it('builds the upstream user agent from the app version', () => {
    setRuntime({ public: { appVersion: '1.2.3' } })
    expect(resolveAppUserAgent()).toBe('poe2-currency-dash/1.2.3 (self-hosted dashboard)')
    setRuntime({ public: {} })
    expect(resolveAppUserAgent()).toBe('poe2-currency-dash/0.0.0 (self-hosted dashboard)')
  })
})
