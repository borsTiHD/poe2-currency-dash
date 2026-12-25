const TRADE_SEARCH_URL = 'https://www.pathofexile.com/trade2/search/poe2'

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Link to the official trade site with a filled in search, same format as the server's `buildTradeSearchUrl`.
 * Nothing is sent from here: the search runs on GGG's page with the visitor's own connection and limits.
 */
export async function buildTradeLink(league: string, query: unknown): Promise<string> {
  const base = `${TRADE_SEARCH_URL}/${encodeURIComponent(league)}`
  if (typeof CompressionStream === 'undefined') return base
  const stream = new Blob([JSON.stringify(query)]).stream().pipeThrough(new CompressionStream('gzip'))
  return `${base}/${toBase64Url(new Uint8Array(await new Response(stream).arrayBuffer()))}`
}
