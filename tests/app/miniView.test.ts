import { describe, expect, it } from 'vitest'
import {
  MINI_MIN_REFRESH_MS,
  buildMiniQuery,
  miniRefreshIntervalMs,
  parseMiniItems,
  parseMiniQuery,
  serializeMiniItems
} from '~/utils/miniView'
import { MAX_WATCHLIST_CATEGORIES, MAX_WATCHLIST_ENTRIES } from '~/utils/watchlist'

describe('parseMiniItems', () => {
  it('parses type:id pairs and skips invalid, unknown and duplicate entries', () => {
    expect(parseMiniItems('Currency:divine, Runes:rune-a,Foo:bar,divine,Currency:,Currency:divine')).toEqual([
      { type: 'Currency', id: 'divine' },
      { type: 'Runes', id: 'rune-a' }
    ])
  })

  it('keeps colons inside ids and accepts repeated query values', () => {
    expect(parseMiniItems(['Currency:a:b', 'Runes:x'])).toEqual([
      { type: 'Currency', id: 'a:b' },
      { type: 'Runes', id: 'x' }
    ])
  })

  it('respects the watchlist entry and category limits', () => {
    const many = Array.from({ length: MAX_WATCHLIST_ENTRIES + 5 }, (_, i) => `Currency:c${i}`).join(',')
    expect(parseMiniItems(many)).toHaveLength(MAX_WATCHLIST_ENTRIES)

    const types = ['Currency', 'Fragments', 'Runes', 'Essences', 'Expedition', 'Ritual', 'Delirium', 'Breach']
    const parsed = parseMiniItems(types.map(type => `${type}:x`).join(','))
    expect(new Set(parsed.map(entry => entry.type)).size).toBe(MAX_WATCHLIST_CATEGORIES)
  })

  it('ignores non-string input', () => {
    expect(parseMiniItems(undefined)).toEqual([])
    expect(parseMiniItems(42)).toEqual([])
  })
})

describe('parseMiniQuery', () => {
  it('applies defaults', () => {
    expect(parseMiniQuery({})).toEqual({
      source: 'items',
      items: [],
      league: undefined,
      target: undefined,
      range: '7d',
      invert: false,
      transparent: false
    })
  })

  it('reads all options', () => {
    expect(parseMiniQuery({
      watchlist: '1',
      league: 'Standard',
      target: 'chaos',
      range: '24h',
      invert: 'true',
      bg: 'Transparent'
    })).toMatchObject({ source: 'watchlist', league: 'Standard', target: 'chaos', range: '24h', invert: true, transparent: true })
  })

  it('accepts short change ranges', () => {
    expect(parseMiniQuery({ range: '1h' }).range).toBe('1h')
    expect(buildMiniQuery({ items: [{ type: 'Currency', id: 'divine' }], range: '6h' })).toMatchObject({ range: '6h' })
  })

  it('rejects unknown ranges and overlong values', () => {
    expect(parseMiniQuery({ range: '1y', league: 'x'.repeat(300) })).toMatchObject({ range: '7d', league: undefined })
  })
})

describe('buildMiniQuery', () => {
  it('round-trips through parseMiniQuery and omits defaults', () => {
    const items = [{ type: 'Currency' as const, id: 'divine' }, { type: 'Runes' as const, id: 'rune-a' }]
    const query = buildMiniQuery({ items, league: 'Standard', target: 'exalted', range: '7d', invert: false })
    expect(query).toEqual({ items: 'Currency:divine,Runes:rune-a', league: 'Standard', target: 'exalted' })
    expect(parseMiniQuery(query)).toMatchObject({ source: 'items', items, league: 'Standard', target: 'exalted' })
  })

  it('prefers the watchlist source over items', () => {
    expect(buildMiniQuery({ watchlist: true, items: [{ type: 'Currency', id: 'divine' }], range: '30d', invert: true }))
      .toEqual({ watchlist: '1', range: '30d', invert: '1' })
  })

  it('serializes at most the watchlist entry limit', () => {
    const items = Array.from({ length: MAX_WATCHLIST_ENTRIES + 3 }, (_, i) => ({ type: 'Currency' as const, id: `c${i}` }))
    expect(serializeMiniItems(items).split(',')).toHaveLength(MAX_WATCHLIST_ENTRIES)
  })
})

describe('miniRefreshIntervalMs', () => {
  it('follows the exchange cache minutes with a one-minute floor', () => {
    expect(miniRefreshIntervalMs(10)).toBe(600_000)
    expect(miniRefreshIntervalMs(0.25)).toBe(MINI_MIN_REFRESH_MS)
    expect(miniRefreshIntervalMs(Number.NaN)).toBe(MINI_MIN_REFRESH_MS)
  })
})
