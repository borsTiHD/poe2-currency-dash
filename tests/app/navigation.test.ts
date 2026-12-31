import { describe, expect, it } from 'vitest'
import { DEFAULT_NAV_STYLE, MARKET_NAV_LINKS, PRIMARY_NAV_LINKS, activeMarketLink, availableNavLinks, isNavLinkActive, isNavStyle, isTabChange, marketLinkTarget } from '~/utils/navigation'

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

  it('describes every market view and has a short tab label', () => {
    expect(MARKET_NAV_LINKS.every(link => link.descriptionKey && link.shortLabelKey)).toBe(true)
  })

  it('offers the arbitrage page as a market view while the GGG exchange is recorded', () => {
    expect(activeMarketLink('/arbitrage')?.to).toBe('/arbitrage')
    expect(availableNavLinks(MARKET_NAV_LINKS, { gggExchange: true })).toEqual(MARKET_NAV_LINKS)
    expect(availableNavLinks(MARKET_NAV_LINKS, { gggExchange: false }).map(link => link.to)).toEqual(['/', '/market', '/market-map'])
  })

  it('defaults to market tabs', () => {
    expect(DEFAULT_NAV_STYLE).toBe('tabs')
  })

  it('validates the navigation style', () => {
    expect(isNavStyle('tabs')).toBe(true)
    expect(isNavStyle('dropdown')).toBe(true)
    expect(isNavStyle('sidebar')).toBe(false)
    expect(isNavStyle(undefined)).toBe(false)
  })

  it('links the market entry to the last used market view', () => {
    expect(marketLinkTarget('/market')).toBe('/market')
    expect(marketLinkTarget('/market-map')).toBe('/market-map')
    expect(marketLinkTarget('/watchlist')).toBe('/')
    expect(marketLinkTarget(undefined)).toBe('/')
  })
})

describe('isTabChange', () => {
  const page = { path: '/admin', matched: [{}] }
  const loaded = { isHydrating: false, payload: { serverRendered: true } }

  it('is true when only the query of the open page changes', () => {
    expect(isTabChange(page, page, loaded)).toBe(true)
    expect(isTabChange(page, page, { isHydrating: false, payload: {} })).toBe(true)
  })

  it('is false for another page and without a page before', () => {
    expect(isTabChange(page, { path: '/', matched: [{}] }, loaded)).toBe(false)
    expect(isTabChange({ path: '/' }, { path: '/', matched: [] }, loaded)).toBe(false)
  })

  it('is false on the first load unless the server has checked the page', () => {
    expect(isTabChange(page, page, { isHydrating: true, payload: {} })).toBe(false)
    expect(isTabChange(page, page, { isHydrating: true, payload: { serverRendered: true } })).toBe(true)
  })
})
