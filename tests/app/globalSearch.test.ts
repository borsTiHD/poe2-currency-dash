import { describe, expect, it } from 'vitest'
import { MAX_RECENT_ITEMS, addRecentItem, parseRecentItems, resolveSearchLeague, searchView } from '~/utils/globalSearch'
import { serializeWatchlist, type WatchlistEntry } from '~/utils/watchlist'

const LEAGUES = [
  { id: 'Standard', name: 'Standard' },
  { id: 'HC Runes', name: 'HC Runes', isCurrent: true },
  { id: 'Runes', name: 'Runes', isCurrent: true }
]

function entry(id: string): WatchlistEntry {
  return { type: 'Currency', id, name: id }
}

describe('recent items', () => {
  it('lists the newest first, every item once and only a few', () => {
    let entries: WatchlistEntry[] = []
    for (let index = 0; index < MAX_RECENT_ITEMS + 2; index++) entries = addRecentItem(entries, entry(`item-${index}`))
    expect(entries).toHaveLength(MAX_RECENT_ITEMS)
    entries = addRecentItem(entries, entry('item-4'))
    expect(entries.map(item => item.id).slice(0, 2)).toEqual(['item-4', `item-${MAX_RECENT_ITEMS + 1}`])
    expect(entries.filter(item => item.id === 'item-4')).toHaveLength(1)
  })

  it('reads stored entries and ignores broken ones', () => {
    expect(parseRecentItems(serializeWatchlist([entry('divine')]))).toEqual([entry('divine')])
    expect(parseRecentItems('{"entries":[{"type":"Nope","id":"x"}]}')).toEqual([])
    expect(parseRecentItems('broken')).toEqual([])
    expect(parseRecentItems(null)).toEqual([])
  })
})

describe('resolveSearchLeague', () => {
  it('keeps a known league and falls back to the current softcore league', () => {
    expect(resolveSearchLeague('Standard', LEAGUES)).toBe('Standard')
    expect(resolveSearchLeague('Gone', LEAGUES)).toBe('Runes')
    expect(resolveSearchLeague(undefined, LEAGUES)).toBe('Runes')
  })

  it('uses the preferred league while the list is missing', () => {
    expect(resolveSearchLeague('Runes', undefined)).toBe('Runes')
    expect(resolveSearchLeague(undefined, [])).toBe('')
  })
})

describe('searchView', () => {
  const stored = { league: 'Runes', range: '30d', invert: true, amount: 5 }

  it('uses the stored settings outside of detail pages', () => {
    expect(searchView({ path: '/market', query: { league: 'Other', range: '1h' } }, stored)).toEqual(stored)
  })

  it('keeps the view of an open detail page', () => {
    expect(searchView({ path: '/currency/divine', query: { league: 'Standard', range: '3d' } }, stored))
      .toEqual({ league: 'Standard', range: '3d', invert: false, amount: undefined })
    expect(searchView({ path: '/currency/divine', query: { invert: '1', amount: '10' } }, stored))
      .toEqual({ league: 'Runes', range: '30d', invert: true, amount: 10 })
  })
})
