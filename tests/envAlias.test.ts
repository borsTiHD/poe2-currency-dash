import { describe, expect, it } from 'vitest'
import { applyEnvAliases } from '../scripts/env-alias.mjs'

describe('applyEnvAliases', () => {
  it('copies POE2_ variables to their NUXT_ names', () => {
    const env: NodeJS.ProcessEnv = { POE2_TRADE_ENABLED: 'false', POE2_DATABASE_URL: 'postgres://db/poe2' }
    applyEnvAliases(env)
    expect(env.NUXT_TRADE_ENABLED).toBe('false')
    expect(env.NUXT_DATABASE_URL).toBe('postgres://db/poe2')
  })

  it('lets POE2_ override an existing NUXT_ value and keeps legacy-only NUXT_ values', () => {
    const env: NodeJS.ProcessEnv = { NUXT_DATABASE_PATH: '/data/snapshots.sqlite', POE2_DATABASE_PATH: '/data/custom.sqlite', NUXT_TRUST_PROXY: 'true' }
    applyEnvAliases(env)
    expect(env.NUXT_DATABASE_PATH).toBe('/data/custom.sqlite')
    expect(env.NUXT_TRUST_PROXY).toBe('true')
  })

  it('keeps empty values and ignores the bare prefix and unrelated variables', () => {
    const env: NodeJS.ProcessEnv = { POE2_SNAPSHOT_LEAGUES: '', POE2_: 'x', PORT: '3000' }
    applyEnvAliases(env)
    expect(env.NUXT_SNAPSHOT_LEAGUES).toBe('')
    expect(Object.keys(env).sort()).toEqual(['NUXT_SNAPSHOT_LEAGUES', 'POE2_', 'POE2_SNAPSHOT_LEAGUES', 'PORT'])
  })
})
