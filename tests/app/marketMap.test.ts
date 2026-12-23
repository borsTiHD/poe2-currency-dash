import { describe, expect, it } from 'vitest'
import type { ExchangeApiResponse, ExchangeLine, ExchangeType, MoversApiResponse } from '~~/shared/types/poe'
import { squarify, type TreemapRect } from '~/utils/treemap'
import {
  MARKET_MAP_COLORS,
  MARKET_MAP_STEPS,
  buildMarketMapData,
  changeColor,
  changeStep,
  isMarketMapSizeMode,
  layoutMarketMap,
  marketMapBreadth,
  marketMapGroupLabel,
  sizeMetricFor,
  type MarketMapItem
} from '~/utils/marketMap'

function exchange(type: ExchangeType, lines: ExchangeLine[], items: ExchangeApiResponse['items'] = []): ExchangeApiResponse {
  return {
    league: 'L',
    type,
    fetchedAt: 0,
    source: 'cache',
    provider: 'poe.ninja',
    sparklineWindowHours: 168,
    core: { primary: 'divine', rates: { exalted: 100, chaos: 20 }, items: [] },
    items,
    lines
  }
}

function area(rect: TreemapRect): number {
  return rect.w * rect.h
}

function overlaps(a: TreemapRect, b: TreemapRect): boolean {
  const eps = 1e-6
  return a.x + eps < b.x + b.w && b.x + eps < a.x + a.w && a.y + eps < b.y + b.h && b.y + eps < a.y + a.h
}

function item(id: string, size: number, extra: Partial<MarketMapItem> = {}): MarketMapItem {
  return { id, name: id, group: '', size, rate: 1, change: 0, ...extra }
}

describe('squarify', () => {
  it('fills the rectangle proportionally without overlaps', () => {
    const values = [60, 30, 20, 10, 6, 4, 2]
    const rect = { x: 0, y: 0, w: 600, h: 400 }
    const rects = squarify(values, rect)
    const total = values.reduce((sum, value) => sum + value, 0)
    rects.forEach((r, index) => {
      expect(area(r)).toBeCloseTo((values[index]! / total) * area(rect), 4)
      expect(r.x).toBeGreaterThanOrEqual(-1e-6)
      expect(r.y).toBeGreaterThanOrEqual(-1e-6)
      expect(r.x + r.w).toBeLessThanOrEqual(rect.w + 1e-6)
      expect(r.y + r.h).toBeLessThanOrEqual(rect.h + 1e-6)
    })
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) expect(overlaps(rects[i]!, rects[j]!)).toBe(false)
    }
  })

  it('puts the largest value in the top-left corner', () => {
    const [first] = squarify([50, 20, 10], { x: 10, y: 20, w: 300, h: 200 })
    expect(first).toMatchObject({ x: 10, y: 20 })
  })

  it('keeps squarish aspect ratios', () => {
    const rects = squarify(Array.from({ length: 16 }, () => 1), { x: 0, y: 0, w: 400, h: 400 })
    for (const r of rects) expect(Math.max(r.w / r.h, r.h / r.w)).toBeLessThan(2.5)
  })

  it('returns empty rectangles for non-positive values and empty input', () => {
    const rects = squarify([10, 0, -5, 10], { x: 0, y: 0, w: 100, h: 100 })
    expect(area(rects[1]!)).toBe(0)
    expect(area(rects[2]!)).toBe(0)
    expect(area(rects[0]!) + area(rects[3]!)).toBeCloseTo(10000, 4)
    expect(squarify([], { x: 0, y: 0, w: 100, h: 100 })).toEqual([])
    expect(squarify([1], { x: 0, y: 0, w: 0, h: 100 })[0]).toMatchObject({ w: 0, h: 0 })
  })
})

describe('layoutMarketMap', () => {
  it('merges tiles that would be too small into an others tile', () => {
    const items = [item('big', 1000), item('mid', 500), item('tiny1', 1), item('tiny2', 1)]
    const layout = layoutMarketMap(items, { width: 400, height: 300, sizeMode: 'linear', metric: 'volume', minTileArea: 900 })
    expect(layout.tiles.filter(tile => tile.kind === 'item').map(tile => tile.item!.id)).toEqual(['big', 'mid'])
    const others = layout.tiles.find(tile => tile.kind === 'others')
    expect(others?.others?.map(entry => entry.id).sort()).toEqual(['tiny1', 'tiny2'])
    expect(area(others!.rect)).toBeGreaterThan(850)
    expect(layout.groups).toHaveLength(1)
    expect(layout.groups[0]!.showLabel).toBe(false)
  })

  it('caps the number of item tiles and sends items without size to others', () => {
    const items = [...Array.from({ length: 10 }, (_, i) => item(`i${i}`, 10)), item('nosize', 0)]
    const layout = layoutMarketMap(items, { width: 1000, height: 1000, sizeMode: 'linear', metric: 'volume', maxTiles: 4, minTileArea: 1 })
    expect(layout.tiles.filter(tile => tile.kind === 'item')).toHaveLength(4)
    expect(layout.tiles.find(tile => tile.kind === 'others')?.others).toHaveLength(7)
  })

  it('compresses size differences with the square root mode', () => {
    const items = [item('a', 10000), item('b', 100)]
    const linear = layoutMarketMap(items, { width: 500, height: 500, sizeMode: 'linear', metric: 'volume', minTileArea: 1 })
    const sqrt = layoutMarketMap(items, { width: 500, height: 500, sizeMode: 'sqrt', metric: 'volume', minTileArea: 1 })
    const ratio = (tiles: typeof linear.tiles) => area(tiles[0]!.rect) / area(tiles[1]!.rect)
    expect(ratio(linear.tiles)).toBeCloseTo(100, 3)
    expect(ratio(sqrt.tiles)).toBeCloseTo(10, 3)
    const equal = layoutMarketMap(items, { width: 500, height: 500, sizeMode: 'equal', metric: 'volume', minTileArea: 1 })
    expect(ratio(equal.tiles)).toBeCloseTo(1, 3)
  })

  it('nests items by group, largest group first, with header space', () => {
    const items = [
      item('a1', 50, { group: 'A' }),
      item('a2', 30, { group: 'A' }),
      item('b1', 200, { group: 'B' }),
      item('b2', 100, { group: 'B' })
    ]
    const layout = layoutMarketMap(items, { width: 800, height: 600, sizeMode: 'linear', metric: 'volume', minTileArea: 1, groupHeader: 20 })
    expect(layout.groups.map(group => group.key)).toEqual(['B', 'A'])
    expect(layout.groups[0]!.rect).toMatchObject({ x: 0, y: 0 })
    for (const group of layout.groups) {
      expect(group.showLabel).toBe(true)
      for (const tile of layout.tiles.filter(entry => entry.group === group.key)) {
        expect(tile.rect.y).toBeGreaterThanOrEqual(group.rect.y + 20 - 1e-6)
        expect(tile.rect.x).toBeGreaterThanOrEqual(group.rect.x - 1e-6)
        expect(tile.rect.x + tile.rect.w).toBeLessThanOrEqual(group.rect.x + group.rect.w + 1e-6)
      }
    }
    expect(layout.tiles.reduce((sum, tile) => sum + tile.share, 0)).toBeCloseTo(1, 6)
  })

  it('returns an empty layout without items or size', () => {
    expect(layoutMarketMap([], { width: 100, height: 100, sizeMode: 'sqrt', metric: 'volume' })).toEqual({ groups: [], tiles: [] })
    expect(layoutMarketMap([item('a', 1)], { width: 0, height: 100, sizeMode: 'sqrt', metric: 'volume' })).toEqual({ groups: [], tiles: [] })
  })
})

describe('market map colors', () => {
  it('maps changes onto symmetric steps with a neutral midpoint', () => {
    expect(changeStep(undefined, 10)).toBeNull()
    expect(changeStep(Number.NaN, 10)).toBeNull()
    expect(changeStep(0, 10)).toBe(0)
    expect(changeStep(0.5, 10)).toBe(0)
    expect(changeStep(1.5, 10)).toBe(1)
    expect(changeStep(-1.5, 10)).toBe(-1)
    expect(changeStep(10, 10)).toBe(MARKET_MAP_STEPS)
    expect(changeStep(-500, 10)).toBe(-MARKET_MAP_STEPS)
  })

  it('returns palette colors for the steps', () => {
    expect(changeColor(undefined, 10)).toBe(MARKET_MAP_COLORS.missing)
    expect(changeColor(0, 10)).toBe(MARKET_MAP_COLORS.neutral)
    expect(changeColor(50, 10)).toBe(MARKET_MAP_COLORS.positive[MARKET_MAP_STEPS - 1])
    expect(changeColor(-50, 10)).toBe(MARKET_MAP_COLORS.negative[MARKET_MAP_STEPS - 1])
  })

  it('counts the breadth of the map', () => {
    const items = [item('a', 1, { change: 5 }), item('b', 1, { change: -5 }), item('c', 1, { change: 0 }), item('d', 1, { change: undefined })]
    expect(marketMapBreadth(items, 10)).toEqual({ up: 1, down: 1, flat: 1, unknown: 1 })
  })
})

describe('buildMarketMapData', () => {
  const lines: ExchangeLine[] = [
    { id: 'divine', primaryValue: 1, volumePrimaryValue: 500 },
    { id: 'exalted', primaryValue: 0.01, volumePrimaryValue: 300 },
    { id: 'chaos', primaryValue: 0.05, volumePrimaryValue: 200 },
    { id: 'mirror', primaryValue: 400 }
  ]
  const items = [
    { id: 'divine', name: 'Divine Orb', category: 'Currency' },
    { id: 'exalted', name: 'Exalted Orb', category: 'Currency' },
    { id: 'chaos', name: 'Chaos Orb', category: 'Currency' },
    { id: 'mirror', name: 'Mirror', category: '[Mirror|Mirror of Kalandra]' }
  ]
  const movers: Pick<MoversApiResponse, 'start' | 'end'> = {
    start: { t: 1, rates: { divine: 1, exalted: 0.01, chaos: 0.04, mirror: 400 } },
    end: { t: 2, rates: { divine: 1, exalted: 0.011, chaos: 0.05, mirror: 400 } }
  }

  it('excludes the target, converts rates and uses snapshot changes', () => {
    const data = buildMarketMapData(exchange('Currency', lines, items), movers, { targetId: 'divine', external: false, invert: false })
    expect(data.metric).toBe('volume')
    expect(data.target?.id).toBe('divine')
    expect(data.items.map(entry => entry.id)).toEqual(['exalted', 'chaos', 'mirror'])
    const exalted = data.items[0]!
    expect(exalted.rate).toBeCloseTo(0.01)
    expect(exalted.change).toBeCloseTo(10)
    expect(exalted.size).toBe(300)
    expect(data.items[2]!.size).toBe(0)
    expect(data.items[2]!.group).toBe('Mirror of Kalandra')
    expect(data.groups).toEqual(['Currency', 'Mirror of Kalandra'])
  })

  it('sizes tiles by the GGG exchange volume in primary units when chosen and available', () => {
    const gggUnits = { 'Currency:exalted': 5000, 'Currency:mirror': 2 }
    const data = buildMarketMapData(exchange('Currency', lines, items), movers, { targetId: 'divine', external: false, invert: false, sizeSource: 'ggg', gggUnits })
    expect(data.metric).toBe('ggg')
    expect(data.items.map(entry => entry.size)).toEqual([50, 0, 800])
    expect(buildMarketMapData(exchange('Currency', lines, items), movers, { targetId: 'divine', external: false, invert: false, sizeSource: 'ggg', gggUnits: {} }).metric).toBe('volume')
    expect(buildMarketMapData(exchange('Currency', lines, items), movers, { targetId: 'divine', external: false, invert: false, gggUnits }).metric).toBe('volume')
  })

  it('adds the GGG supply and rate swing independent of the size source', () => {
    const gggStats = { 'Currency:exalted': { stock: 1200, tradedHours: 24, swing: 2.5 }, 'Currency:mirror': { stock: null, tradedHours: 1, swing: null } }
    const data = buildMarketMapData(exchange('Currency', lines, items), movers, { targetId: 'divine', external: false, invert: false, gggStats })
    expect(data.metric).toBe('volume')
    expect(data.items.find(entry => entry.id === 'exalted')).toMatchObject({ gggStock: 1200, gggSwing: 2.5 })
    expect(data.items.find(entry => entry.id === 'mirror')).toMatchObject({ gggStock: undefined, gggSwing: undefined })
  })

  it('follows the inverted display direction', () => {
    const data = buildMarketMapData(exchange('Currency', lines, items), movers, { targetId: 'divine', external: false, invert: true })
    const exalted = data.items.find(entry => entry.id === 'exalted')!
    expect(exalted.rate).toBeCloseTo(100)
    expect(exalted.change).toBeCloseTo((1 / 1.1 - 1) * 100)
  })

  it('leaves changes empty without snapshots and handles missing exchange data', () => {
    const data = buildMarketMapData(exchange('Currency', lines, items), undefined, { targetId: 'divine', external: false, invert: false })
    expect(data.items.every(entry => entry.change === undefined)).toBe(true)
    expect(buildMarketMapData(undefined, movers, { targetId: 'divine', external: false, invert: false })).toEqual({ items: [], metric: 'none', groups: [] })
  })

  it('uses typical currency targets for non-Currency categories', () => {
    const runes = exchange('Runes', [{ id: 'rune', primaryValue: 0.5, listingCount: 4 }])
    const data = buildMarketMapData(runes, undefined, { targetId: 'exalted', external: false, invert: false })
    expect(data.metric).toBe('listings')
    expect(data.items[0]!.rate).toBeCloseTo(50)
  })
})

describe('market map helpers', () => {
  it('cleans upstream group labels', () => {
    expect(marketMapGroupLabel('[CrestShield|Crest Shield]')).toBe('Crest Shield')
    expect(marketMapGroupLabel('[Quiver]')).toBe('Quiver')
    expect(marketMapGroupLabel(' Body Armour ')).toBe('Body Armour')
  })

  it('picks the size metric', () => {
    expect(sizeMetricFor([{ volumePrimaryValue: 2 }, { listingCount: 3 }])).toBe('volume')
    expect(sizeMetricFor([{ listingCount: 3 }])).toBe('listings')
    expect(sizeMetricFor([{}])).toBe('none')
  })

  it('validates size modes', () => {
    expect(isMarketMapSizeMode('sqrt')).toBe(true)
    expect(isMarketMapSizeMode('linear')).toBe(true)
    expect(isMarketMapSizeMode('equal')).toBe(true)
    expect(isMarketMapSizeMode('log')).toBe(false)
  })
})
