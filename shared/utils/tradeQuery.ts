/** GGG Trade search query (shared by the server trade client and the static demo build). */
export interface TradeQueryParams {
  baseType?: string
  name?: string
  rarity?: 'normal' | 'magic' | 'rare' | 'unique' | 'any'
  minItemLevel?: number
  maxItemLevel?: number
  minQuality?: number
  corrupted?: boolean
  instantBuyout?: boolean
  onlineOnly?: boolean
}

/** GGG Trade listing status: `securable` = Instant Buyout only (the in-game market), `available` = Instant Buyout and In Person. */
export function resolveTradeListingStatus(params: Pick<TradeQueryParams, 'instantBuyout' | 'onlineOnly'>): 'securable' | 'available' | 'any' {
  if (params.instantBuyout !== false) return 'securable'
  return params.onlineOnly === false ? 'any' : 'available'
}

export function buildTradeSearchBody(params: TradeQueryParams): Record<string, unknown> {
  const query: Record<string, unknown> = {
    status: { option: resolveTradeListingStatus(params) }
  }
  if (params.baseType) query.type = params.baseType
  if (params.name) query.name = params.name

  const typeFilters: Record<string, unknown> = {}
  if (params.rarity && params.rarity !== 'any') typeFilters.rarity = { option: params.rarity }
  if (params.minItemLevel !== undefined || params.maxItemLevel !== undefined) {
    typeFilters.ilvl = {
      ...(params.minItemLevel !== undefined ? { min: params.minItemLevel } : {}),
      ...(params.maxItemLevel !== undefined ? { max: params.maxItemLevel } : {})
    }
  }
  if (params.minQuality !== undefined) typeFilters.quality = { min: params.minQuality }

  const filters: Record<string, unknown> = {}
  if (Object.keys(typeFilters).length) filters.type_filters = { filters: typeFilters }
  if (typeof params.corrupted === 'boolean') {
    filters.misc_filters = { filters: { corrupted: { option: params.corrupted ? 'true' : 'false' } } }
  }
  if (Object.keys(filters).length) query.filters = filters

  return { query, sort: { price: 'asc' } }
}
