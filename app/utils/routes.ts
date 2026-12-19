export interface CurrencyDetailLinkQuery {
  league?: string
  type?: string
  target?: string
  range?: string
  invert?: boolean
  amount?: number
}

export function currencyDetailLink(
  id: string,
  query: CurrencyDetailLinkQuery = {}
): { path: string, query: Record<string, string> } {
  const params: Record<string, string> = {}
  if (query.league) params.league = query.league
  if (query.type) params.type = query.type
  if (query.target) params.target = query.target
  if (query.range) params.range = query.range
  if (query.invert) {
    params.invert = '1'
    if (query.amount !== undefined && query.amount !== 1 && Number.isFinite(query.amount) && query.amount > 0) params.amount = String(query.amount)
  }
  return {
    path: `/currency/${encodeURIComponent(id)}`,
    query: params
  }
}
