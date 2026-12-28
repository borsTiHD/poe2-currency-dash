export interface TradeRange {
  min?: number
  max?: number
}

/** Values of the item itself, named like GGG's equipment filters. */
export type TradeEquipmentFilter = 'ar' | 'ev' | 'es' | 'ward' | 'block' | 'spirit' | 'pdps' | 'edps' | 'crit' | 'aps' | 'reload_time' | 'rune_sockets'

export interface TradeStatFilter extends TradeRange {
  /** GGG stat ids, any of them counts. */
  ids: string[]
}

/** Everything a GGG Trade search can ask for (tracked items, price check and the static demo build). */
export interface TradeQueryParams {
  baseType?: string
  /** Exact name of a unique; GGG rejects every other name. */
  name?: string
  /** Free text, also finds the random names of rare items and parts of a name. */
  term?: string
  /** Item class of GGG Trade, e.g. `armour.gloves`; not needed with a base type. */
  category?: string
  rarity?: 'normal' | 'magic' | 'rare' | 'unique' | 'nonunique' | 'any'
  minItemLevel?: number
  maxItemLevel?: number
  minQuality?: number
  maxQuality?: number
  equipment?: Partial<Record<TradeEquipmentFilter, TradeRange>>
  stats?: TradeStatFilter[]
  /** How many of the stats a listing needs; missing = all. */
  minMatches?: number
  corrupted?: boolean
  instantBuyout?: boolean
  onlineOnly?: boolean
}

/** GGG Trade listing status: `securable` = Instant Buyout only (the in-game market), `available` = Instant Buyout and In Person. */
export function resolveTradeListingStatus(params: Pick<TradeQueryParams, 'instantBuyout' | 'onlineOnly'>): 'securable' | 'available' | 'any' {
  if (params.instantBuyout !== false) return 'securable'
  return params.onlineOnly === false ? 'any' : 'available'
}

function rangeOf(min?: number, max?: number): TradeRange | undefined {
  if (min === undefined && max === undefined) return undefined
  return { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) }
}

function buildStatGroups(stats: TradeStatFilter[], minMatches?: number): Array<Record<string, unknown>> {
  const entries = ({ ids, min, max }: TradeStatFilter) => {
    const value = rangeOf(min, max)
    return ids.map(id => ({ id, ...(value ? { value } : {}) }))
  }
  if (minMatches !== undefined && minMatches < stats.length) {
    return [{ type: 'count', value: { min: minMatches }, filters: stats.flatMap(entries) }]
  }
  const required = stats.filter(stat => stat.ids.length === 1).flatMap(entries)
  return [
    ...(required.length ? [{ type: 'and', filters: required }] : []),
    ...stats.filter(stat => stat.ids.length > 1).map(stat => ({ type: 'count', value: { min: 1 }, filters: entries(stat) }))
  ]
}

export function buildTradeSearchBody(params: TradeQueryParams): Record<string, unknown> {
  const query: Record<string, unknown> = {
    status: { option: resolveTradeListingStatus(params) }
  }
  if (params.baseType) query.type = params.baseType
  if (params.name) query.name = params.name
  if (params.term) query.term = params.term

  const typeFilters: Record<string, unknown> = {}
  if (params.rarity && params.rarity !== 'any') typeFilters.rarity = { option: params.rarity }
  if (params.category && !params.baseType) typeFilters.category = { option: params.category }
  const itemLevel = rangeOf(params.minItemLevel, params.maxItemLevel)
  if (itemLevel) typeFilters.ilvl = itemLevel
  const quality = rangeOf(params.minQuality, params.maxQuality)
  if (quality) typeFilters.quality = quality
  const equipment = Object.fromEntries(Object.entries(params.equipment ?? {})
    .map(([id, range]) => [id, rangeOf(range.min, range.max)])
    .filter(([, range]) => range))

  const filters: Record<string, unknown> = {}
  if (Object.keys(typeFilters).length) filters.type_filters = { filters: typeFilters }
  if (Object.keys(equipment).length) filters.equipment_filters = { filters: equipment }
  if (typeof params.corrupted === 'boolean') {
    filters.misc_filters = { filters: { corrupted: { option: params.corrupted ? 'true' : 'false' } } }
  }
  if (Object.keys(filters).length) query.filters = filters
  if (params.stats?.length) query.stats = buildStatGroups(params.stats, params.minMatches)

  return { query, sort: { price: 'asc' } }
}
