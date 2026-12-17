export interface CurrencyDetailLinkQuery {
  league?: string
  type?: string
  target?: string
  range?: string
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
  return {
    path: `/currency/${encodeURIComponent(id)}`,
    query: params
  }
}
