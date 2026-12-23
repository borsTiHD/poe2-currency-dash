import { describe, expect, it } from 'vitest'
import type { ExchangeApiResponse, ExchangeLine, ExchangeType } from '~~/shared/types/poe'
import {
  MAX_WATCHLIST_CATEGORIES,
  MAX_WATCHLIST_ENTRIES,
  buildWatchlistRows,
  moveWatchlistEntry,
  parseWatchlist,
  serializeWatchlist,
  sortWatchlistRows,
  toggleWatchlistEntry,
  type WatchlistEntry
} from '~/utils/watchlist'
import { EXCHANGE_TYPES } from '~~/shared/types/constants'

function exchange(type: ExchangeType, lines: ExchangeLine[], core: ExchangeApiResponse['core']): ExchangeApiResponse {
  return {
    league: 'L',
    type,
    fetchedAt: 0,
    source: 'cache',
    provider: 'poe.ninja',
    sparklineWindowHours: 168,
    core,
    items: [],
    lines
  } as unknown as ExchangeApiResponse
}

describe('watchlist storage', () => {
  it('parses valid entries, drops invalid and duplicate ones', () => {
    const raw = JSON.stringify({
      entries: [
        { type: 'Currency', id: 'divine', name: 'Divine Orb' },
        { type: 'Currency', id: 'divine' },
        { type: 'Bogus', id: 'x' },
        { type: 'Runes', id: '' },
        { type: 'Runes', id: 'rune', image: 'img' }
      ]
    })
    expect(parseWatchlist(raw)).toEqual([
      { type: 'Currency', id: 'divine', name: 'Divine Orb' },
      { type: 'Runes', id: 'rune', image: 'img' }
    ])
    expect(parseWatchlist('nope')).toEqual([])
    expect(parseWatchlist(null)).toEqual([])
    expect(parseWatchlist(serializeWatchlist([{ type: 'Currency', id: 'chaos' }]))).toEqual([{ type: 'Currency', id: 'chaos' }])
  })

  it('toggles entries and enforces entry and category limits', () => {
    const added = toggleWatchlistEntry([], { type: 'Currency', id: 'divine' })
    expect(added.result).toBe('added')
    expect(toggleWatchlistEntry(added.entries, { type: 'Currency', id: 'divine' })).toEqual({ entries: [], result: 'removed' })

    const full = Array.from({ length: MAX_WATCHLIST_ENTRIES }, (_, i) => ({ type: 'Currency' as ExchangeType, id: `c${i}` }))
    expect(toggleWatchlistEntry(full, { type: 'Currency', id: 'new' }).result).toBe('limitEntries')

    const types: ExchangeType[] = EXCHANGE_TYPES.filter(type => type !== 'TrackedItems').slice(0, MAX_WATCHLIST_CATEGORIES)
    const spread: WatchlistEntry[] = types.map(type => ({ type, id: 'x' }))
    const other = EXCHANGE_TYPES.find(type => !types.includes(type))!
    expect(toggleWatchlistEntry(spread, { type: other, id: 'y' }).result).toBe('limitCategories')
    expect(toggleWatchlistEntry(spread, { type: types[0]!, id: 'y' }).result).toBe('added')
  })

  it('moves entries within bounds', () => {
    const list: WatchlistEntry[] = [{ type: 'Currency', id: 'a' }, { type: 'Currency', id: 'b' }]
    expect(moveWatchlistEntry(list, 'Currency:b', -1).map(e => e.id)).toEqual(['b', 'a'])
    expect(moveWatchlistEntry(list, 'Currency:a', -1)).toBe(list)
  })
})

describe('buildWatchlistRows', () => {
  const currency = exchange('Currency', [
    { id: 'divine', primaryValue: 1, name: 'Divine Orb', sparkline: { totalChange: 0, data: [0, 0] } },
    { id: 'exalted', primaryValue: 0.004, name: 'Exalted Orb', sparkline: { totalChange: 25, data: [0, 25] } }
  ], { primary: 'divine', rates: { exalted: 250 }, items: [] } as unknown as ExchangeApiResponse['core'])
  const runes = exchange('Runes', [
    { id: 'rune', primaryValue: 0.02, name: 'Rune', sparkline: { totalChange: 0, data: [0, 0] } }
  ], { primary: 'divine', rates: { exalted: 250, chaos: 50 }, items: [] } as unknown as ExchangeApiResponse['core'])
  const entries: WatchlistEntry[] = [
    { type: 'Currency', id: 'exalted' },
    { type: 'Runes', id: 'rune' },
    { type: 'Runes', id: 'gone', name: 'Gone Rune' },
    { type: 'Fragments', id: 'frag' }
  ]

  it('converts every category into the shared typical target', () => {
    const rows = buildWatchlistRows(entries, {
      Currency: { exchange: currency, external: true, loading: false, error: false },
      Runes: {
        exchange: runes,
        movers: { league: 'L', type: 'Runes', range: '24h', start: { t: 1, rates: { rune: 0.01, exalted: 0.004 } }, end: { t: 2, rates: { rune: 0.02, exalted: 0.004 } }, unsettled: { start: [], end: [] } },
        external: false,
        loading: false,
        error: false
      },
      Fragments: { external: false, loading: true, error: false }
    }, { targetId: 'exalted', invert: false })

    expect(rows.map(r => r.status)).toEqual(['ok', 'ok', 'missing', 'loading'])
    expect(rows[0]).toMatchObject({ name: 'Exalted Orb', rate: 1 })
    expect(rows[0]!.change).toBeUndefined()
    expect(rows[1]!.rate).toBeCloseTo(5)
    expect(rows[1]!.change).toBeCloseTo(100)
    expect(rows[2]!.name).toBe('Gone Rune')
  })

  it('uses the provider sparkline for 7d and honours inversion', () => {
    const rows = buildWatchlistRows([{ type: 'Currency', id: 'exalted' }], {
      Currency: { exchange: currency, external: true, loading: false, error: false }
    }, { targetId: 'divine', invert: true })
    expect(rows[0]!.rate).toBeCloseTo(250)
    expect(rows[0]!.change).toBeCloseTo(-20)
    expect(rows[0]!.sparkline.length).toBe(2)
  })

  it('marks failed categories and sorts rows', () => {
    const rows = buildWatchlistRows([{ type: 'Fragments', id: 'frag' }], {
      Fragments: { external: false, loading: false, error: true }
    }, { targetId: 'divine', invert: false })
    expect(rows[0]!.status).toBe('error')

    const sorted = sortWatchlistRows([
      { ...rows[0]!, key: 'a', name: 'B', change: 1 },
      { ...rows[0]!, key: 'b', name: 'A', change: 5 },
      { ...rows[0]!, key: 'c', name: 'C', change: undefined }
    ], 'change')
    expect(sorted.map(r => r.key)).toEqual(['b', 'a', 'c'])
    expect(sortWatchlistRows(sorted, 'name').map(r => r.name)).toEqual(['A', 'B', 'C'])
  })
})
