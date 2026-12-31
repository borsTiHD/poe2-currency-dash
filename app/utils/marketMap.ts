import type { ExchangeApiResponse, GggItemStats, MoversApiResponse } from '~~/shared/types/poe'
import type { ChangeRangeMode } from '~~/shared/types/constants'
import { priceConversion, type PriceConversion } from '~~/shared/utils/priceOrigin'
import { invertRateValue, resolveLines, resolveTypicalCurrencyLines, toTarget, type ResolvedLine } from '~/utils/rates'
import { lineRangeChange } from '~/utils/movers'
import { findTarget } from '~/utils/watchlist'
import { squarify, type TreemapRect } from '~/utils/treemap'
import { isFinitePositive } from '~~/shared/utils/values'

export const MARKET_MAP_SIZE_MODES = ['sqrt', 'linear', 'equal'] as const
export type MarketMapSizeMode = typeof MARKET_MAP_SIZE_MODES[number]
export type MarketMapSizeMetric = 'volume' | 'ggg' | 'listings' | 'none'
export const MARKET_MAP_SIZE_SOURCES = ['provider', 'ggg'] as const
export type MarketMapSizeSource = typeof MARKET_MAP_SIZE_SOURCES[number]

export function isMarketMapSizeSource(value: unknown): value is MarketMapSizeSource {
  return typeof value === 'string' && (MARKET_MAP_SIZE_SOURCES as readonly string[]).includes(value)
}

export const MARKET_MAP_MAX_TILES = 150
export const MARKET_MAP_MIN_TILE_AREA = 1100
export const MARKET_MAP_GROUP_HEADER = 20
export const MARKET_MAP_STEPS = 5

/** Change (in %) that maps to the most saturated color, per range. */
export const MARKET_MAP_CHANGE_CAP: Record<ChangeRangeMode, number> = {
  '1h': 1,
  '6h': 3,
  '24h': 5,
  '3d': 10,
  '7d': 15,
  '30d': 30,
  '90d': 50,
  'all': 50
}

export const MARKET_MAP_COLORS = {
  neutral: '#3d424b',
  missing: '#2a2d33',
  others: '#33363d',
  positive: ['#34503f', '#2f6643', '#2b7c47', '#26924b', '#1fa84f'],
  negative: ['#57393b', '#723a3c', '#8c3a3d', '#a7393d', '#c2373c']
} as const

export interface MarketMapItem {
  id: string
  name: string
  image?: string
  hint?: string
  group: string
  size: number
  rate: number | null
  change?: number
  /** Typical units on offer at the GGG exchange. */
  gggStock?: number
  /** Typical distance (percent) of the hourly GGG rate from its median. */
  gggSwing?: number
  /** Set when the price is converted instead of coming from trades against the target. */
  conversion?: PriceConversion | null
}

export interface MarketMapData {
  items: MarketMapItem[]
  target?: ResolvedLine
  metric: MarketMapSizeMetric
  groups: string[]
}

export interface MarketMapTile {
  key: string
  kind: 'item' | 'others'
  group: string
  rect: TreemapRect
  item?: MarketMapItem
  others?: MarketMapItem[]
  share: number
}

export interface MarketMapGroupBox {
  key: string
  rect: TreemapRect
  showLabel: boolean
  share: number
}

export interface MarketMapLayout {
  groups: MarketMapGroupBox[]
  tiles: MarketMapTile[]
}

export function isMarketMapSizeMode(value: unknown): value is MarketMapSizeMode {
  return typeof value === 'string' && (MARKET_MAP_SIZE_MODES as readonly string[]).includes(value)
}

/** Upstream categories like `[CrestShield|Crest Shield]` or `[Quiver]` -> display text. */
export function marketMapGroupLabel(raw: string): string {
  const match = /^\[([^\]]*)\]$/.exec(raw.trim())
  if (!match) return raw.trim()
  const parts = match[1]!.split('|')
  return (parts[parts.length - 1] ?? '').trim()
}

export function sizeMetricFor(lines: Array<Pick<ResolvedLine, 'volumePrimaryValue' | 'listingCount'>>): MarketMapSizeMetric {
  if (lines.some(line => isFinitePositive(line.volumePrimaryValue))) return 'volume'
  if (lines.some(line => isFinitePositive(line.listingCount))) return 'listings'
  return 'none'
}

function sizeOf(line: ResolvedLine, metric: MarketMapSizeMetric, gggUnits?: Record<string, number>): number {
  if (metric === 'ggg') {
    const units = gggUnits?.[`${line.type}:${line.id}`]
    return isFinitePositive(units) && isFinitePositive(line.primaryValue) ? units * line.primaryValue : 0
  }
  const value = metric === 'volume' ? line.volumePrimaryValue : metric === 'listings' ? line.listingCount : 1
  return isFinitePositive(value) ? value : 0
}

/** Every line of a category converted into the target (rate + range change), target excluded. */
export function buildMarketMapData(
  exchange: ExchangeApiResponse | undefined,
  movers: Pick<MoversApiResponse, 'start' | 'end'> | undefined,
  options: { targetId: string, external: boolean, invert: boolean, sizeSource?: MarketMapSizeSource, gggUnits?: Record<string, number>, gggStats?: Record<string, GggItemStats>, currency?: ExchangeApiResponse }
): MarketMapData {
  if (!exchange) return { items: [], metric: 'none', groups: [] }
  const lines = resolveLines(exchange, options.currency)
  const target = findTarget(lines, resolveTypicalCurrencyLines(exchange, options.currency), options.targetId)
  const gggUnits = options.gggUnits
  const useGgg = options.sizeSource === 'ggg' && lines.some(line => isFinitePositive(gggUnits?.[`${line.type}:${line.id}`]))
  const metric = useGgg ? 'ggg' : sizeMetricFor(lines)
  const groups = new Set<string>()
  const items: MarketMapItem[] = []
  for (const line of lines) {
    if (target && line.id === target.id) continue
    const group = marketMapGroupLabel(line.category ?? '')
    groups.add(group)
    const stats = options.gggStats?.[`${line.type}:${line.id}`]
    const item: MarketMapItem = {
      id: line.id,
      name: line.name,
      image: line.image,
      hint: line.baseType,
      group,
      size: sizeOf(line, metric, gggUnits),
      rate: null,
      gggStock: stats?.stock ?? undefined,
      gggSwing: stats?.swing ?? undefined
    }
    if (target) {
      const rate = toTarget(line.primaryValue, target.primaryValue)
      item.rate = options.invert ? invertRateValue(rate) : rate
      item.conversion = priceConversion(line, target)
      item.change = lineRangeChange(line, target, {
        external: options.external,
        invert: options.invert,
        movers
      }).change
    }
    items.push(item)
  }
  return { items, target, metric, groups: [...groups] }
}

function weightOf(item: MarketMapItem, mode: MarketMapSizeMode, metric: MarketMapSizeMetric): number {
  if (mode === 'equal' || metric === 'none') return 1
  if (!(item.size > 0)) return 0
  return mode === 'sqrt' ? Math.sqrt(item.size) : item.size
}

const byWeight = (a: { weight: number, item: MarketMapItem }, b: { weight: number, item: MarketMapItem }) =>
  b.weight - a.weight || a.item.name.localeCompare(b.item.name)

/**
 * Nested squarified layout: groups (categories) first, then the items of each group,
 * largest in the top-left. Items too small to read (or beyond `maxTiles`) are merged
 * into one "others" tile per group.
 */
export function layoutMarketMap(
  items: MarketMapItem[],
  options: {
    width: number
    height: number
    sizeMode: MarketMapSizeMode
    metric: MarketMapSizeMetric
    maxTiles?: number
    minTileArea?: number
    groupHeader?: number
  }
): MarketMapLayout {
  const { width, height } = options
  const maxTiles = options.maxTiles ?? MARKET_MAP_MAX_TILES
  const minTileArea = options.minTileArea ?? MARKET_MAP_MIN_TILE_AREA
  const header = options.groupHeader ?? MARKET_MAP_GROUP_HEADER
  if (!items.length || width <= 0 || height <= 0) return { groups: [], tiles: [] }

  const weighted = items
    .map(item => ({ item, weight: weightOf(item, options.sizeMode, options.metric) }))
    .sort(byWeight)
  const totalWeight = weighted.reduce((sum, entry) => sum + entry.weight, 0)
  const area = width * height
  const minWeight = totalWeight > 0 ? (totalWeight * minTileArea) / area : 0

  interface GroupBucket { key: string, kept: typeof weighted, others: typeof weighted, weight: number }
  const buckets = new Map<string, GroupBucket>()
  let keptCount = 0
  for (const entry of weighted) {
    const bucket = buckets.get(entry.item.group) ?? { key: entry.item.group, kept: [], others: [], weight: 0 }
    buckets.set(entry.item.group, bucket)
    if (entry.weight > 0 && entry.weight >= minWeight && keptCount < maxTiles) {
      bucket.kept.push(entry)
      keptCount++
    } else {
      bucket.others.push(entry)
    }
  }

  const othersWeight = (bucket: GroupBucket) => {
    if (!bucket.others.length) return 0
    const sum = bucket.others.reduce((total, entry) => total + entry.weight, 0)
    return Math.max(sum, minWeight || 1)
  }
  for (const bucket of buckets.values()) {
    bucket.weight = bucket.kept.reduce((total, entry) => total + entry.weight, 0) + othersWeight(bucket)
  }

  const groupList = [...buckets.values()]
    .filter(bucket => bucket.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.key.localeCompare(b.key))
  const groupTotal = groupList.reduce((sum, bucket) => sum + bucket.weight, 0)
  const nested = groupList.length > 1
  const groupRects = nested
    ? squarify(groupList.map(bucket => bucket.weight), { x: 0, y: 0, w: width, h: height })
    : [{ x: 0, y: 0, w: width, h: height }]

  const groups: MarketMapGroupBox[] = []
  const tiles: MarketMapTile[] = []
  groupList.forEach((bucket, index) => {
    const rect = groupRects[index]!
    const showLabel = nested && rect.h >= header * 2.5 && rect.w >= 72
    groups.push({ key: bucket.key, rect, showLabel, share: groupTotal > 0 ? bucket.weight / groupTotal : 0 })
    const inner = showLabel ? { x: rect.x, y: rect.y + header, w: rect.w, h: rect.h - header } : rect
    const values = [...bucket.kept.map(entry => entry.weight), othersWeight(bucket)]
    const rects = squarify(values, inner)
    bucket.kept.forEach((entry, itemIndex) => {
      tiles.push({
        key: `item:${entry.item.id}`,
        kind: 'item',
        group: bucket.key,
        rect: rects[itemIndex]!,
        item: entry.item,
        share: totalWeight > 0 ? entry.weight / totalWeight : 0
      })
    })
    if (bucket.others.length) {
      tiles.push({
        key: `others:${bucket.key}`,
        kind: 'others',
        group: bucket.key,
        rect: rects[rects.length - 1]!,
        others: bucket.others.map(entry => entry.item),
        share: totalWeight > 0 ? bucket.others.reduce((sum, entry) => sum + entry.weight, 0) / totalWeight : 0
      })
    }
  })
  return { groups, tiles }
}

/** -STEPS..STEPS (0 = about unchanged), null when the change is unknown. */
export function changeStep(change: number | undefined, cap: number): number | null {
  if (change === undefined || !Number.isFinite(change)) return null
  const ratio = Math.min(Math.abs(change) / Math.max(cap, Number.EPSILON), 1)
  if (ratio < 0.1) return 0
  const step = Math.max(1, Math.ceil(ratio * MARKET_MAP_STEPS))
  return change > 0 ? step : -step
}

export function changeColor(change: number | undefined, cap: number): string {
  const step = changeStep(change, cap)
  if (step === null) return MARKET_MAP_COLORS.missing
  if (step === 0) return MARKET_MAP_COLORS.neutral
  const palette = step > 0 ? MARKET_MAP_COLORS.positive : MARKET_MAP_COLORS.negative
  return palette[Math.abs(step) - 1]!
}

/** Number of items that rose, fell, stayed about flat or have no change for the range. */
export function marketMapBreadth(items: MarketMapItem[], cap: number): { up: number, down: number, flat: number, unknown: number } {
  const out = { up: 0, down: 0, flat: 0, unknown: 0 }
  for (const item of items) {
    const step = changeStep(item.change, cap)
    if (step === null) out.unknown++
    else if (step > 0) out.up++
    else if (step < 0) out.down++
    else out.flat++
  }
  return out
}
