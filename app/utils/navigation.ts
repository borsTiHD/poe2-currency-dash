export interface NavLink {
  to: string
  labelKey: string
  descriptionKey?: string
  icon: string
}

/** Views of the same market data, grouped under one "Market" entry in the header. */
export const MARKET_NAV_LINKS: NavLink[] = [
  { to: '/', labelKey: 'header.marketOverview', descriptionKey: 'header.marketOverviewDescription', icon: 'i-lucide-layout-grid' },
  { to: '/market', labelKey: 'header.marketTable', descriptionKey: 'header.marketTableDescription', icon: 'i-lucide-table-2' },
  { to: '/market-map', labelKey: 'header.marketMap', descriptionKey: 'header.marketMapDescription', icon: 'i-lucide-layout-panel-left' }
]

export const PRIMARY_NAV_LINKS: NavLink[] = [
  { to: '/watchlist', labelKey: 'header.watchlist', icon: 'i-lucide-star' },
  { to: '/portfolio', labelKey: 'header.portfolio', icon: 'i-lucide-wallet' },
  { to: '/item-search', labelKey: 'header.itemSearch', icon: 'i-lucide-search' }
]

export const SERVER_INFO_NAV_LINK: NavLink = { to: '/server-info', labelKey: 'header.serverInfo', icon: 'i-lucide-server' }

/** Detail pages belong to the market overview. */
export function isNavLinkActive(link: Pick<NavLink, 'to'>, path: string): boolean {
  if (link.to === '/') return path === '/' || path.startsWith('/currency/')
  return path === link.to || path.startsWith(`${link.to}/`)
}

export function activeMarketLink(path: string): NavLink | undefined {
  return MARKET_NAV_LINKS.find(link => isNavLinkActive(link, path))
}
