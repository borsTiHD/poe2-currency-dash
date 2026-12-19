import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { buildTradeSearchUrl, formatTradeErrorMessage, isRecentListing } from '~~/server/utils/tradeApi'
import { buildTradeSearchBody, resolveTradeListingStatus } from '~~/shared/utils/tradeQuery'

describe('trade search body', () => {
  it('builds base-item filters for PoE2 trade2', () => {
    const body = buildTradeSearchBody({
      baseType: 'Heavy Belt',
      rarity: 'normal',
      minItemLevel: 82,
      minQuality: 20,
      corrupted: false
    })
    expect(body.sort).toEqual({ price: 'asc' })
    expect(body.query).toEqual({
      status: { option: 'securable' },
      type: 'Heavy Belt',
      filters: {
        type_filters: {
          filters: {
            rarity: { option: 'normal' },
            ilvl: { min: 82 },
            quality: { min: 20 }
          }
        },
        misc_filters: {
          filters: {
            corrupted: { option: 'false' }
          }
        }
      }
    })
  })

  it('supports unique names and online mode any', () => {
    const body = buildTradeSearchBody({
      name: 'Headhunter',
      rarity: 'unique',
      instantBuyout: false,
      onlineOnly: false
    })
    expect(body.query).toEqual({
      status: { option: 'any' },
      name: 'Headhunter',
      filters: {
        type_filters: {
          filters: {
            rarity: { option: 'unique' }
          }
        }
      }
    })
  })

  it('omits rarity filter for any and omits empty filters', () => {
    const body = buildTradeSearchBody({ baseType: 'Heavy Belt', rarity: 'any', minItemLevel: 80, maxItemLevel: 85 })
    expect(body.query).toEqual({
      status: { option: 'securable' },
      type: 'Heavy Belt',
      filters: {
        type_filters: {
          filters: {
            ilvl: { min: 80, max: 85 }
          }
        }
      }
    })
  })
})

describe('trade listing status', () => {
  it('defaults to instant buyout and falls back to the online option for in-person listings', () => {
    expect(resolveTradeListingStatus({})).toBe('securable')
    expect(resolveTradeListingStatus({ onlineOnly: false })).toBe('securable')
    expect(resolveTradeListingStatus({ instantBuyout: false })).toBe('available')
    expect(resolveTradeListingStatus({ instantBuyout: false, onlineOnly: true })).toBe('available')
    expect(resolveTradeListingStatus({ instantBuyout: false, onlineOnly: false })).toBe('any')
  })
})

describe('recent listing detection', () => {
  const now = Date.parse('2026-12-19T16:00:00Z')
  it('flags listings indexed within the minimum age', () => {
    expect(isRecentListing('2026-12-19T15:59:45Z', now, 30_000)).toBe(true)
    expect(isRecentListing('2026-12-19T15:59:30Z', now, 30_000)).toBe(false)
    expect(isRecentListing('2026-12-18T10:00:00Z', now, 30_000)).toBe(false)
  })
  it('keeps listings without a parseable indexed time', () => {
    expect(isRecentListing(undefined, now, 30_000)).toBe(false)
    expect(isRecentListing('not a date', now, 30_000)).toBe(false)
  })
})

describe('pretrade official search URL', () => {
  it('encodes the query object as gzip base64url path segment', () => {
    const params = {
      baseType: 'Heavy Belt',
      rarity: 'normal' as const,
      minItemLevel: 82,
      minQuality: 0
    }
    const url = new URL(buildTradeSearchUrl('Conquerors of Wraeclast', params))
    expect(url.origin).toBe('https://www.pathofexile.com')
    expect(url.pathname).toContain('/trade2/search/poe2/Conquerors%20of%20Wraeclast/')
    const encoded = url.pathname.split('/').at(-1)!
    const decoded = JSON.parse(gunzipSync(Buffer.from(encoded, 'base64url')).toString('utf8'))
    expect(decoded).toEqual(buildTradeSearchBody(params).query)
  })
})

describe('trade error message formatting', () => {
  it('extracts a concise title from HTML proxy errors', () => {
    const body = '<html>\r\n<head><title>405 Not Allowed</title></head>\r\n<body><center><h1>405 Not Allowed</h1></center><hr><center>openresty</center></body></html>'
    expect(formatTradeErrorMessage(body, 405)).toBe('Trade API request failed: 405 Not Allowed')
  })

  it('keeps JSON error messages and falls back for empty bodies', () => {
    expect(formatTradeErrorMessage(JSON.stringify({ error: { message: 'Invalid query' } }), 400)).toBe('Invalid query')
    expect(formatTradeErrorMessage('', 502)).toBe('Trade API request failed with HTTP 502')
  })
})
