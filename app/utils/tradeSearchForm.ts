export type TradeSearchRarity = 'normal' | 'magic' | 'rare' | 'unique' | 'any'

export interface TradeSearchFormState {
  league: string
  baseType: string
  name: string
  rarity: TradeSearchRarity
  minItemLevel: string
  minQuality: string
}

export interface TradeSearchFormInput {
  league?: unknown
  baseType?: unknown
  name?: unknown
  rarity?: unknown
  minItemLevel?: unknown
  minQuality?: unknown
}

export function inputText(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

export function parseRarityValue(value: unknown): TradeSearchRarity {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return ['normal', 'magic', 'rare', 'unique', 'any'].includes(normalized)
    ? normalized as TradeSearchRarity
    : 'normal'
}

export function normalizeTradeSearchForm(input: TradeSearchFormInput): TradeSearchFormState {
  return {
    league: inputText(input.league),
    baseType: inputText(input.baseType),
    name: inputText(input.name),
    rarity: parseRarityValue(input.rarity),
    minItemLevel: inputText(input.minItemLevel),
    minQuality: inputText(input.minQuality)
  }
}

export function parseTradeSearchRouteQuery(query: Record<string, unknown>): TradeSearchFormState {
  return normalizeTradeSearchForm(query)
}

export function tradeSearchToUrlQuery(state: TradeSearchFormState): Record<string, string> {
  const query: Record<string, string> = {}
  if (state.league) query.league = state.league
  if (state.baseType) query.baseType = state.baseType
  if (state.name) query.name = state.name
  if (state.rarity !== 'normal') query.rarity = state.rarity
  if (state.minItemLevel) query.minItemLevel = state.minItemLevel
  if (state.minQuality) query.minQuality = state.minQuality
  return query
}

export function tradeSearchOptionalNumber(value: unknown): number | undefined {
  const text = inputText(value)
  if (!text) return undefined
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : undefined
}
