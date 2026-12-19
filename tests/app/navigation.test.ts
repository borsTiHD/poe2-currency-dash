import { describe, expect, it } from 'vitest'
import { MARKET_NAV_LINKS, PRIMARY_NAV_LINKS, activeMarketLink, isNavLinkActive } from '~/utils/navigation'

describe('navigation', () => {
  it('marks the market overview active on the dashboard and detail pages', () => {
    expect(activeMarketLink('/')?.to).toBe('/')
    expect(activeMarketLink('/currency/divine')?.to).toBe('/')
  })

  it('keeps market table and market map apart', () => {
    expect(activeMarketLink('/market')?.to).toBe('/market')
    expect(activeMarketLink('/market-map')?.to).toBe('/market-map')
    expect(activeMarketLink('/watchlist')).toBeUndefined()
  })

  it('matches primary links only on their own path', () => {
    const watchlist = PRIMARY_NAV_LINKS.find(link => link.to === '/watchlist')!
    expect(isNavLinkActive(watchlist, '/watchlist')).toBe(true)
    expect(isNavLinkActive(watchlist, '/portfolio')).toBe(false)
  })

  it('describes every market view', () => {
    expect(MARKET_NAV_LINKS.every(link => link.descriptionKey)).toBe(true)
  })
})
