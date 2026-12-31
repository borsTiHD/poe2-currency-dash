import type { H3Event } from 'h3'
import { describe, expect, it } from 'vitest'
import { assertRateLimit, MAX_PARAM_LENGTH, readLeagueParam } from '~~/server/utils/apiRequest'
import { createRateLimiter } from '~~/server/utils/rateLimit'
import { installNitroGlobals } from './helpers/nitro'

installNitroGlobals({})

describe('assertRateLimit', () => {
  it('returns the client and answers with 429 and the waiting time above the limit', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000 })
    const event = { ip: '10.0.0.1' } as unknown as H3Event & { headers?: Record<string, unknown> }
    expect(assertRateLimit(event, limiter)).toBe('10.0.0.1')
    expect(() => assertRateLimit(event, limiter, 'Slow down')).toThrow(expect.objectContaining({ statusCode: 429, statusMessage: 'Slow down' }))
    expect((event.headers as unknown as Record<string, number>)['Retry-After']).toBeGreaterThan(0)
    expect(assertRateLimit({ ip: '10.0.0.2' } as unknown as H3Event, limiter)).toBe('10.0.0.2')
  })
})

describe('readLeagueParam', () => {
  it('accepts one name of reasonable length', () => {
    expect(readLeagueParam({ league: 'Rise' })).toBe('Rise')
    for (const league of [undefined, '', ['Rise', 'Standard'], 'x'.repeat(MAX_PARAM_LENGTH + 1)]) {
      expect(() => readLeagueParam({ league })).toThrow(expect.objectContaining({ statusCode: 400 }))
    }
  })
})
