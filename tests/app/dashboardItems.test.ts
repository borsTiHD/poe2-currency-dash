import { describe, expect, it } from 'vitest'
import type { ExchangeType } from '~~/shared/types/poe'
import { DEFAULT_CURRENCY_IDS } from '~~/shared/types/constants'
import {
  MAX_DASHBOARD_CATEGORIES,
  MAX_DASHBOARD_ITEMS,
  availableSelection,
  defaultCardIds,
  defaultSelectionIds,
  dashboardItemTypes,
  historyAsSparkline,
  parseDashboardItems,
  selectDashboardItems,
  sparklineAsHistory,
  type DashboardItem
} from '~/utils/dashboardItems'

const TYPES: ExchangeType[] = ['Runes', 'Essences', 'Fragments', 'Abyss', 'Ritual', 'Breach']
const CATALOG: DashboardItem[] = [
  { type: 'Currency', id: 'divine', name: 'Divine Orb' },
  ...TYPES.map(type => ({ type, id: `item-${type}`, name: type }))
]
const lookup = (id: string) => CATALOG.find(item => item.id === id)

describe('parseDashboardItems', () => {
  it('keeps valid entries once and drops the rest', () => {
    expect(parseDashboardItems([
      { type: 'Runes', id: 'iron', name: 'Iron Rune', image: 'https://x/i.png', extra: 1 },
      { type: 'Runes', id: 'iron' },
      { type: 'Nope', id: 'x' },
      { type: 'Currency', id: '' },
      null
    ])).toEqual([{ type: 'Runes', id: 'iron', name: 'Iron Rune', image: 'https://x/i.png' }])
    expect(parseDashboardItems([])).toEqual([])
    expect(parseDashboardItems('x')).toBeUndefined()
  })

  it('applies the item and category limits to stored lists', () => {
    const many = Array.from({ length: MAX_DASHBOARD_ITEMS + 5 }, (_, i) => ({ type: 'Currency', id: `c${i}` }))
    expect(parseDashboardItems(many)).toHaveLength(MAX_DASHBOARD_ITEMS)
    const parsed = parseDashboardItems(CATALOG)!
    expect(dashboardItemTypes(parsed)).toHaveLength(MAX_DASHBOARD_CATEGORIES)
  })
})

describe('selectDashboardItems', () => {
  it('keeps the order of existing entries, appends new ones and removes the rest', () => {
    const current = [CATALOG[1]!, CATALOG[0]!]
    expect(selectDashboardItems(current, ['divine', 'item-Essences', 'unknown'], lookup)).toEqual({
      items: [CATALOG[0], lookup('item-Essences')]
    })
  })

  it('counts Currency and the other list for the category limit', () => {
    const others = TYPES.slice(0, MAX_DASHBOARD_CATEGORIES - 1).map(type => lookup(`item-${type}`)!)
    const blocked = selectDashboardItems([], ['divine', `item-${TYPES.at(-1)}`], lookup, others)
    expect(blocked).toEqual({ items: [CATALOG[0]], limit: 'limitCategories' })
    expect(selectDashboardItems([], ['item-Runes'], lookup, others).limit).toBeUndefined()
  })

  it('stops at the item limit', () => {
    const current = Array.from({ length: MAX_DASHBOARD_ITEMS }, (_, i): DashboardItem => ({ type: 'Currency', id: `c${i}` }))
    const result = selectDashboardItems(current, [...current.map(item => item.id), 'divine'], lookup)
    expect(result.items).toHaveLength(MAX_DASHBOARD_ITEMS)
    expect(result.limit).toBe('limitItems')
  })
})

describe('historyAsSparkline', () => {
  const HOUR = 3_600_000
  const now = 1000 * HOUR

  it('carries the last known price forward and leaves the time before the first point empty', () => {
    const points = [{ t: now - 2 * HOUR, v: 5 }, { t: now, v: 7 }]
    expect(historyAsSparkline(points, 5, 4, now)).toEqual([null, null, 5, 5, 7])
  })

  it('is empty without points', () => {
    expect(historyAsSparkline([], 5, 4, now)).toEqual([])
  })
})

describe('sparklineAsHistory', () => {
  const HOUR = 3_600_000
  const now = 1000 * HOUR

  it('spreads the points over the window, ends now and skips gaps', () => {
    expect(sparklineAsHistory([null, 2, null, 4], 72, now)).toEqual([{ t: now - 48 * HOUR, v: 2 }, { t: now, v: 4 }])
    expect(sparklineAsHistory([1], 72, now)).toEqual([])
  })
})

describe('selection of a category', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g']

  it('starts with the known currencies, else with the first items', () => {
    expect(defaultCardIds('Currency', ['chaos', 'other', 'divine'])).toEqual(['divine', 'chaos'])
    expect(defaultCardIds('Currency', ids)).toEqual(['a', 'b', 'c'])
    expect(defaultCardIds('Runes', ['divine', ...ids])).toEqual(['divine', 'a', 'b'])
    expect(defaultSelectionIds('Runes', ids)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(defaultSelectionIds('Currency', ['x', DEFAULT_CURRENCY_IDS[1]!])).toEqual([DEFAULT_CURRENCY_IDS[1]])
  })

  it('changes a stored selection only when it has to', () => {
    const defaults = () => ['a']
    expect(availableSelection(undefined, ids, defaults)).toEqual(['a'])
    expect(availableSelection([], ids, defaults)).toBeNull()
    expect(availableSelection(['b', 'c'], ids, defaults)).toBeNull()
    expect(availableSelection(['b', 'gone'], ids, defaults)).toEqual(['b'])
    expect(availableSelection(['gone'], ids, defaults)).toEqual(['a'])
  })
})
