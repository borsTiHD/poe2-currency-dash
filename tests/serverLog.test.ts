import { afterEach, describe, expect, it } from 'vitest'
import { isServerLogEnabled, resolveServerLogLevel } from '~~/server/utils/serverLog'

const originalEnv = process.env.NUXT_SERVER_LOG_LEVEL

function installRuntime(serverLogLevel?: string) {
  ;(globalThis as unknown as { useRuntimeConfig: () => unknown }).useRuntimeConfig = () => ({ serverLogLevel })
}

afterEach(() => {
  if (originalEnv === undefined) delete process.env.NUXT_SERVER_LOG_LEVEL
  else process.env.NUXT_SERVER_LOG_LEVEL = originalEnv
  installRuntime('warn')
})

describe('server log level', () => {
  it('defaults to warn', () => {
    delete process.env.NUXT_SERVER_LOG_LEVEL
    installRuntime(undefined)
    expect(resolveServerLogLevel()).toBe('warn')
    expect(isServerLogEnabled('warn')).toBe(true)
    expect(isServerLogEnabled('info')).toBe(false)
    expect(isServerLogEnabled('debug')).toBe(false)
  })

  it('reads the runtime config level', () => {
    delete process.env.NUXT_SERVER_LOG_LEVEL
    installRuntime('info')
    expect(resolveServerLogLevel()).toBe('info')
    expect(isServerLogEnabled('info')).toBe(true)
    expect(isServerLogEnabled('debug')).toBe(false)
  })

  it('lets the env override runtime config and supports aliases', () => {
    process.env.NUXT_SERVER_LOG_LEVEL = 'verbose'
    installRuntime('warn')
    expect(resolveServerLogLevel()).toBe('debug')
    process.env.NUXT_SERVER_LOG_LEVEL = 'off'
    expect(resolveServerLogLevel()).toBe('silent')
    expect(isServerLogEnabled('error')).toBe(false)
  })
})
