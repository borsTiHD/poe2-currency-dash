export interface NavLink {
  to: string
  labelKey: string
  shortLabelKey?: string
  descriptionKey?: string
  icon: string
  /** Only shown while this server feature is on. */
  feature?: NavFeature
}

export type NavFeature = 'gggExchange'

export const NAV_STYLES = ['dropdown', 'tabs'] as const
export type NavStyle = typeof NAV_STYLES[number]
export const DEFAULT_NAV_STYLE: NavStyle = 'tabs'
export const NAV_STYLE_COOKIE = 'poe2-dashboard:nav-style'
export const MARKET_VIEW_COOKIE = 'poe2-dashboard:market-view'
export const PREFERENCE_COOKIE_MAX_AGE = 365 * 24 * 60 * 60

/** Views of the same market data, grouped under one "Market" entry in the header. */
export const MARKET_NAV_LINKS: NavLink[] = [
  { to: '/', labelKey: 'header.marketOverview', shortLabelKey: 'header.marketOverviewShort', descriptionKey: 'header.marketOverviewDescription', icon: 'i-lucide-layout-grid' },
  { to: '/market', labelKey: 'header.marketTable', shortLabelKey: 'header.marketTableShort', descriptionKey: 'header.marketTableDescription', icon: 'i-lucide-table-2' },
  { to: '/market-map', labelKey: 'header.marketMap', shortLabelKey: 'header.marketMapShort', descriptionKey: 'header.marketMapDescription', icon: 'i-lucide-layout-panel-left' },
  { to: '/arbitrage', labelKey: 'header.arbitrage', shortLabelKey: 'header.arbitrageShort', descriptionKey: 'header.arbitrageDescription', icon: 'i-lucide-repeat', feature: 'gggExchange' }
]

export const PRIMARY_NAV_LINKS: NavLink[] = [
  { to: '/watchlist', labelKey: 'header.watchlist', icon: 'i-lucide-star' },
  { to: '/portfolio', labelKey: 'header.portfolio', icon: 'i-lucide-wallet' },
  { to: '/price-check', labelKey: 'header.priceCheck', icon: 'i-lucide-tag' },
  { to: '/armoury', labelKey: 'header.armoury', icon: 'i-lucide-swords' }
]

export const SERVER_INFO_NAV_LINK: NavLink = { to: '/server-info', labelKey: 'header.serverInfo', icon: 'i-lucide-server' }
/** Explains where the prices come from; linked from the footer, the menus and next to prices. */
export const DATA_INFO_NAV_LINK: NavLink = { to: '/data-info', labelKey: 'header.dataInfo', icon: 'i-lucide-book-open' }
/** Only for signed-in admins. */
export const ADMIN_NAV_LINK: NavLink = { to: '/admin', labelKey: 'header.admin', icon: 'i-lucide-shield-check' }

export function availableNavLinks(links: NavLink[], features: Record<NavFeature, boolean>): NavLink[] {
  return links.filter(link => !link.feature || features[link.feature])
}

/** Detail pages belong to the market overview. */
export function isNavLinkActive(link: Pick<NavLink, 'to'>, path: string): boolean {
  if (link.to === '/') return path === '/' || path.startsWith('/currency/')
  return path === link.to || path.startsWith(`${link.to}/`)
}

export function activeMarketLink(path: string): NavLink | undefined {
  return MARKET_NAV_LINKS.find(link => isNavLinkActive(link, path))
}

export function isNavStyle(value: unknown): value is NavStyle {
  return typeof value === 'string' && (NAV_STYLES as readonly string[]).includes(value)
}

/** Target of the plain "Market" link in tabs mode: the last used market view, else the overview. */
export function marketLinkTarget(lastView: unknown): string {
  return MARKET_NAV_LINKS.find(link => link.to === lastView)?.to ?? '/'
}

/**
 * Whether a navigation stays on the open page and only changes its query, e.g. the tab.
 * On the first load `from` is this page already: the server has to check it, and without
 * server rendering (demo build) the browser.
 */
export function isTabChange(
  to: { path: string },
  from: { path: string, matched: readonly unknown[] },
  app: { isHydrating?: boolean, payload: { serverRendered?: boolean } }
): boolean {
  if (import.meta.server || (app.isHydrating && !app.payload.serverRendered)) return false
  return to.path === from.path && from.matched.length > 0
}
