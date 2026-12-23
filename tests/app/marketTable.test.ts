import { describe, expect, it } from 'vitest'
import type { ExchangeApiResponse, ExchangeLine, ExchangeType, MarketApiResponse, MoversApiResponse } from '~~/shared/types/poe'
import {
  availableMarketCategories,
  buildMarketRowsFromExchange,
  buildMarketRowsFromOverview,
  filterMarketRows,
  marketBreadth,
  pageCount,
  rankMarketMovers,
  type MarketRow
} from '~/utils/marketTable'

function exchange(type: ExchangeType, lines: ExchangeLine[]): ExchangeApiResponse {
  return {
    league: 'L',
    type,
    fetchedAt: 0,
    source: 'cache',
    provider: 'poe.ninja',
    sparklineWindowHours: 168,
    core: { primary: 'divine', rates: { exalted: 100, chaos: 20 }, items: [] },
    items: [],
    lines
  }
}

function market(partial: Partial<MarketApiResponse>): MarketApiResponse {
  return {
    league: 'L',
    range: '24h',
    generatedAt: 0,
    intervalMinutes: 60,
    categories: [],
    references: {},
    items: [],
    ...partial
  }
}

function row(type: ExchangeType, id: string, extra: Partial<MarketRow> = {}): MarketRow {
  return { key: `${type}:${id}`, type, id, name: id, group: '', rate: 1, sparkline: [], ...extra }
}

describe('buildMarketRowsFromExchange', () => {
  const data = exchange('Runes', [
    { id: 'iron', name: 'Iron Rune', primaryValue: 0.1, volumePrimaryValue: 50, category: '[Rune|Rune]' },
    { id: 'axe', name: 'Axe', primaryValue: 2, listingCount: 7, baseType: 'Hatchet' }
  ])
  const movers: Pick<MoversApiResponse, 'start' | 'end'> = {
    start: { t: 0, rates: { iron: 0.05, exalted: 0.01 } },
    end: { t: 1, rates: { iron: 0.1, exalted: 0.01 } }
  }

  it('converts rate and volume into the target and keeps listings', () => {
    const rows = buildMarketRowsFromExchange(data, movers, { targetId: 'exalted', external: false, invert: false })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ key: 'Runes:iron', group: 'Rune', rate: 10, volume: 5000, change: 100 })
    expect(rows[1]).toMatchObject({ hint: 'Hatchet', listings: 7, rate: 200 })
    expect(rows[1]!.change).toBeUndefined()
  })

  it('inverts the rate but not the volume', () => {
    const rows = buildMarketRowsFromExchange(data, movers, { targetId: 'exalted', external: false, invert: true })
    expect(rows[0]!.rate).toBeCloseTo(0.1)
    expect(rows[0]!.volume).toBe(5000)
    expect(rows[0]!.change).toBeCloseTo(-50)
  })

  it('converts GGG exchange units into the target, also when the rate is inverted', () => {
    const gggUnits = { 'Runes:iron': 300 }
    expect(buildMarketRowsFromExchange(data, movers, { targetId: 'exalted', external: false, invert: false, gggUnits })[0]!.gggVolume).toBe(3000)
    const gggStats = { coveredHours: 24, stats: { 'Runes:iron': { stock: 40, tradedHours: 20, swing: 3 } } }
    for (const invert of [false, true]) {
      expect(buildMarketRowsFromExchange(data, movers, { targetId: 'exalted', external: false, invert, gggStats })[0])
        .toMatchObject({ gggStock: 40, gggStockValue: 400, gggSwing: 3, gggLiquidity: 400 })
    }
    const inverted = buildMarketRowsFromExchange(data, movers, { targetId: 'exalted', external: false, invert: true, gggUnits })
    expect(inverted[0]!.gggVolume).toBe(3000)
    expect(inverted[1]!.gggVolume).toBeUndefined()
  })

  it('excludes the target line', () => {
    const currency = exchange('Currency', [
      { id: 'divine', primaryValue: 1 },
      { id: 'exalted', primaryValue: 0.01 }
    ])
    expect(buildMarketRowsFromExchange(currency, undefined, { targetId: 'exalted', external: false, invert: false }).map(r => r.id)).toEqual(['divine'])
  })
})

describe('buildMarketRowsFromOverview', () => {
  const response = market({
    references: {
      Currency: { start: { divine: 1, exalted: 0.004 }, end: { divine: 1, exalted: 0.005 } },
      Runes: { start: null, end: { divine: 1, exalted: 0.005 } }
    },
    items: [
      { type: 'Currency', id: 'exalted', name: 'Exalted Orb', value: 0.005, startValue: 0.004 },
      { type: 'Currency', id: 'divine', name: 'Divine Orb', value: 1, startValue: 1, volume: 10 },
      { type: 'Runes', id: 'iron', name: 'Iron Rune', value: 0.1, category: '[Rune|Rune]', listingCount: 3 }
    ]
  })

  it('converts every category with its own reference values', () => {
    const rows = buildMarketRowsFromOverview(response, { targetId: 'exalted', invert: false })
    expect(rows.map(r => r.key)).toEqual(['Currency:divine', 'Runes:iron'])
    expect(rows[0]).toMatchObject({ rate: 200, volume: 2000 })
    expect(rows[0]!.change).toBeCloseTo(-20)
    expect(rows[1]).toMatchObject({ rate: 20, group: 'Rune', listings: 3 })
    expect(rows[1]!.change).toBeUndefined()
  })

  it('adds the GGG exchange volume in the target', () => {
    const rows = buildMarketRowsFromOverview(response, { targetId: 'exalted', invert: false, gggUnits: { 'Currency:divine': 2, 'Runes:iron': 50 } })
    expect(rows.map(r => r.gggVolume)).toEqual([400, 1000])
  })

  it('leaves the rate empty without a reference for the target', () => {
    const rows = buildMarketRowsFromOverview(response, { targetId: 'chaos', invert: false })
    expect(rows.every(r => r.rate === null)).toBe(true)
  })

  it('inverts rate and change direction', () => {
    const rows = buildMarketRowsFromOverview(response, { targetId: 'exalted', invert: true })
    expect(rows[0]!.rate).toBeCloseTo(0.005)
    expect(rows[0]!.change).toBeCloseTo(25)
  })
})

describe('filterMarketRows', () => {
  const rows = [
    row('Currency', 'a', { volume: 1 }),
    row('Currency', 'b', { volume: 10 }),
    row('Currency', 'c', { volume: 100 }),
    row('Currency', 'd', { volume: 1000 }),
    row('UniqueWeapons', 'axe', { listings: 2, hint: 'Hatchet' }),
    row('UniqueWeapons', 'sword', { listings: 200, group: 'Sword' })
  ]

  it('searches name, id, base type and group', () => {
    expect(filterMarketRows(rows, { query: 'hatch', liquidOnly: false }).rows.map(r => r.id)).toEqual(['axe'])
    expect(filterMarketRows(rows, { query: 'SWORD', liquidOnly: false }).rows.map(r => r.id)).toEqual(['sword'])
  })

  it('filters categories', () => {
    expect(filterMarketRows(rows, { query: '', types: new Set<ExchangeType>(['UniqueWeapons']), liquidOnly: false }).rows).toHaveLength(2)
  })

  it('hides the lower liquidity quartile per category', () => {
    const result = filterMarketRows(rows, { query: '', liquidOnly: true })
    expect(result.rows.map(r => r.id)).toEqual(['b', 'c', 'd', 'axe', 'sword'])
    expect(result.hiddenIlliquid).toBe(1)
  })

  it('prefers the GGG supply per category and keeps the volume rule elsewhere', () => {
    const supply: Record<string, number> = { a: 400, b: 300, c: 200, d: 100 }
    const withGgg = rows.map(entry => entry.type === 'Currency' ? { ...entry, gggLiquidity: supply[entry.id] } : entry)
    const result = filterMarketRows(withGgg, { query: '', liquidOnly: true })
    expect(result.rows.map(r => r.id)).toEqual(['a', 'b', 'c', 'axe', 'sword'])
  })
})

describe('rankMarketMovers', () => {
  const rows = [
    row('Runes', 'up', { change: 20, gggLiquidity: 50, hint: 'base' }),
    row('Essences', 'down', { change: -10, gggLiquidity: 40 }),
    row('Runes', 'unknown', { gggLiquidity: 60 }),
    row('UniqueArmours', 'unique', { change: -90, listings: 30 })
  ]

  it('leaves out items without exchange trading while liquid only is on', () => {
    const result = rankMarketMovers(rows, { liquidOnly: true, hint: item => `${item.type} ${item.hint ?? ''}`.trim() })
    expect(result.rising.map(entry => [entry.type, entry.id, entry.hint])).toEqual([['Runes', 'up', 'Runes base']])
    expect(result.falling.map(entry => entry.id)).toEqual(['down'])
    expect(result.hiddenIlliquid).toBe(1)
  })

  it('does not rank prices that have not held yet', () => {
    const result = rankMarketMovers([...rows, row('Essences', 'spike', { change: 900, gggLiquidity: 70, unsettled: true })], { liquidOnly: true })
    expect(result.rising.map(entry => entry.id)).toEqual(['up'])
    expect(result.unsettled.map(entry => entry.id)).toEqual(['spike'])
    const shown = rankMarketMovers([...rows, row('Essences', 'spike', { change: 900, gggLiquidity: 70, unsettled: true })], { liquidOnly: true, showOutliers: true })
    expect(shown.rising.map(entry => [entry.id, entry.unsettled])).toEqual([['spike', true], ['up', undefined]])
  })

  it('ranks everything otherwise and when there is no exchange data', () => {
    expect(rankMarketMovers(rows, { liquidOnly: false }).falling.map(entry => entry.id)).toEqual(['unique', 'down'])
    const withoutGgg = rows.map(item => ({ ...item, gggLiquidity: undefined }))
    expect(rankMarketMovers(withoutGgg, { liquidOnly: true }).falling.map(entry => entry.id)).toContain('unique')
  })
})

describe('helpers', () => {
  it('lists categories with items and counts breadth and pages', () => {
    expect(availableMarketCategories([
      { type: 'Currency', tracked: true, status: 'ok', latestAt: 1, startAt: null, itemCount: 3 },
      { type: 'Runes', tracked: true, status: 'ok', latestAt: 1, startAt: null, itemCount: 0 },
      { type: 'Essences', tracked: true, status: 'stale', latestAt: 1, startAt: null, itemCount: 0 }
    ]).map(c => c.type)).toEqual(['Currency'])
    expect(marketBreadth([row('Currency', 'a', { change: 5 }), row('Currency', 'b', { change: -1 }), row('Currency', 'c', { change: 0 }), row('Currency', 'd')]))
      .toEqual({ up: 1, down: 1, flat: 1 })
    expect(pageCount(0, 50)).toBe(1)
    expect(pageCount(101, 50)).toBe(3)
  })
})
