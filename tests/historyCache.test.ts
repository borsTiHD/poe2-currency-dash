import { beforeEach, describe, expect, it } from 'vitest'
import type { HistoryApiResponse } from '~~/shared/types/poe'
import {
  HISTORY_CACHE_MAX_ENTRY_POINTS,
  HISTORY_CACHE_MAX_POINTS,
  HISTORY_CACHE_TTL_MS,
  alignHistorySince,
  bumpHistoryVersion,
  clearHistoryCache,
  historyCacheKey,
  historyCacheSize,
  readCachedHistory,
  readHistoryVersion,
  storeCachedHistory
} from '~~/server/utils/historyCache'

const HOUR = 3_600_000

function response(points: number): HistoryApiResponse {
  return {
    league: 'L',
    type: 'Currency',
    target: 'divine',
    points: { chaos: Array.from({ length: points }, (_, t) => ({ t, v: 1 })) },
    volumes: {},
    snapshotCount: points,
    snapshotIntervalMinutes: 60,
    resolutionMinutes: null
  }
}

beforeEach(() => clearHistoryCache())

describe('alignHistorySince', () => {
  it('moves since up to the next bucket start and keeps bucket starts', () => {
    expect(alignHistorySince(10 * HOUR, HOUR)).toBe(10 * HOUR)
    expect(alignHistorySince(10 * HOUR + 1, HOUR)).toBe(11 * HOUR)
    expect(alignHistorySince(11 * HOUR - 1, HOUR)).toBe(11 * HOUR)
  })
})

describe('historyCacheKey', () => {
  it('ignores the id order but not the other parameters', () => {
    const base = { league: 'L', type: 'Currency', target: 'divine', ids: ['a', 'b'], since: 1, metaOnly: false, resolution: 60, intervalMinutes: 60 }
    expect(historyCacheKey(base)).toBe(historyCacheKey({ ...base, ids: ['b', 'a'] }))
    expect(historyCacheKey(base)).not.toBe(historyCacheKey({ ...base, since: 2 }))
    expect(historyCacheKey(base)).not.toBe(historyCacheKey({ ...base, target: 'exalted' }))
    expect(historyCacheKey(base)).not.toBe(historyCacheKey({ ...base, intervalMinutes: 30 }))
  })
})

describe('history cache', () => {
  it('returns entries until the version changes or the TTL passes', () => {
    const value = response(3)
    const version = readHistoryVersion('L', 'Currency')
    storeCachedHistory('k', version, value, 0)
    expect(readCachedHistory('k', version, 1000)).toBe(value)
    expect(readCachedHistory('k', version, HISTORY_CACHE_TTL_MS + 1)).toBeNull()

    storeCachedHistory('k', version, value, 0)
    bumpHistoryVersion('L', 'Currency')
    expect(readHistoryVersion('L', 'Currency')).toBe(version + 1)
    expect(readHistoryVersion('L', 'Runes')).toBe(0)
    expect(readCachedHistory('k', readHistoryVersion('L', 'Currency'), 0)).toBeNull()
    expect(historyCacheSize()).toEqual({ entries: 0, points: 0 })
  })

  it('skips oversized entries and evicts the least recently used ones over the point budget', () => {
    storeCachedHistory('huge', 0, response(HISTORY_CACHE_MAX_ENTRY_POINTS + 1), 0)
    expect(readCachedHistory('huge', 0, 0)).toBeNull()

    const perEntry = HISTORY_CACHE_MAX_ENTRY_POINTS
    const fit = Math.floor(HISTORY_CACHE_MAX_POINTS / perEntry)
    for (let i = 0; i < fit; i++) storeCachedHistory(`e${i}`, 0, response(perEntry), 0)
    expect(readCachedHistory('e0', 0, 0)).not.toBeNull()
    storeCachedHistory('extra', 0, response(perEntry), 0)
    expect(readCachedHistory('e1', 0, 0)).toBeNull()
    expect(readCachedHistory('e0', 0, 0)).not.toBeNull()
    expect(readCachedHistory('extra', 0, 0)).not.toBeNull()
    expect(historyCacheSize().points).toBeLessThanOrEqual(HISTORY_CACHE_MAX_POINTS)
  })
})
