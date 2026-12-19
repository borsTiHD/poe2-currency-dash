import { describe, expect, it } from 'vitest'
import {
  LAYOUT_SECTIONS,
  hiddenColumnsOf,
  hiddenSectionsOf,
  isNavPathHideable,
  parseHiddenColumns,
  parseHiddenNav,
  setColumnHidden,
  visibleNavLinks,
  visibleSorting,
  parseHiddenSections,
  serializeHiddenSections,
  setSectionHidden,
  showAllSections
} from '~/utils/layoutSections'

describe('layout sections', () => {
  it('parses known keys and drops unknown or duplicate entries', () => {
    expect(parseHiddenSections('dashboard.movers, detail.volume,dashboard.movers,dashboard.chart,foo')).toEqual(['dashboard.movers', 'detail.volume'])
    expect(parseHiddenSections(null)).toEqual([])
    expect(parseHiddenSections(42)).toEqual([])
    expect(parseHiddenSections('')).toEqual([])
  })

  it('round-trips through the cookie format', () => {
    const keys = ['dashboard.table', 'detail.change']
    expect(parseHiddenSections(serializeHiddenSections(keys))).toEqual(keys)
  })

  it('hides and shows a section without touching others', () => {
    const hidden = setSectionHidden([], 'dashboard', 'movers', true)
    expect(hidden).toEqual(['dashboard.movers'])
    expect(setSectionHidden(hidden, 'dashboard', 'movers', true)).toBe(hidden)
    const both = setSectionHidden(hidden, 'detail', 'volume', true)
    expect(setSectionHidden(both, 'dashboard', 'movers', false)).toEqual(['detail.volume'])
  })

  it('ignores sections that are not hideable', () => {
    const keys = ['dashboard.movers']
    expect(setSectionHidden(keys, 'dashboard', 'chart', true)).toBe(keys)
  })

  it('shows all sections of one page only', () => {
    expect(showAllSections(['dashboard.movers', 'detail.volume', 'dashboard.table'], 'dashboard')).toEqual(['detail.volume'])
  })

  it('lists hidden sections in display order', () => {
    const hidden = hiddenSectionsOf(['dashboard.table', 'dashboard.stats', 'detail.rates'], 'dashboard')
    expect(hidden.map(section => section.id)).toEqual(['stats', 'table'])
  })

  it('uses unique section ids per page', () => {
    for (const sections of Object.values(LAYOUT_SECTIONS)) {
      const ids = sections.map(section => section.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })

  it('only hides optional navigation entries', () => {
    expect(parseHiddenNav('/portfolio,/,/server-info,/market-map')).toEqual(['/portfolio', '/market-map'])
    expect(isNavPathHideable('/')).toBe(false)
    expect(isNavPathHideable('/watchlist')).toBe(true)
  })

  it('keeps a hidden navigation entry while its page is open', () => {
    const links = [{ to: '/' }, { to: '/market' }, { to: '/market-map' }]
    expect(visibleNavLinks(links, ['/market', '/market-map'], link => link.to === '/market').map(link => link.to)).toEqual(['/', '/market'])
  })

  it('tracks hidden table columns per table', () => {
    const keys = setColumnHidden(parseHiddenColumns('currency.volume,currency.name,market.foo'), 'market', 'listings', true)
    expect(keys).toEqual(['currency.volume', 'market.listings'])
    expect(hiddenColumnsOf(keys, 'currency')).toEqual(['volume'])
    expect(setColumnHidden(keys, 'currency', 'name', true)).toBe(keys)
  })

  it('falls back to a visible sort column when the sorted column is hidden', () => {
    const name = { id: 'name', desc: false }
    const visible = (id: string) => id !== 'price'
    expect(visibleSorting([{ id: 'change', desc: true }], [], visible, name)).toEqual([{ id: 'change', desc: true }])
    expect(visibleSorting([{ id: 'price', desc: true }], [{ id: 'price', desc: true }, { id: 'volume', desc: true }], visible, name)).toEqual([{ id: 'volume', desc: true }])
    expect(visibleSorting([{ id: 'price', desc: true }], [{ id: 'price', desc: true }], visible, name)).toEqual([name])
  })
})
