import {
  DEFAULT_NAV_STYLE,
  MARKET_VIEW_COOKIE,
  NAV_STYLE_COOKIE,
  PREFERENCE_COOKIE_MAX_AGE,
  isNavStyle,
  marketLinkTarget,
  type NavStyle
} from '~/utils/navigation'

/**
 * Header navigation preferences. Stored in cookies (not localStorage) so the
 * server renders the chosen layout and the tab bar does not pop in after hydration;
 * shared state keeps header, tab bar and settings menu in sync.
 */
export function useNavPreferences() {
  const cookieOptions = { maxAge: PREFERENCE_COOKIE_MAX_AGE, sameSite: 'lax' as const, path: '/' }
  const styleCookie = useCookie<string | null>(NAV_STYLE_COOKIE, { ...cookieOptions, default: () => null })
  const viewCookie = useCookie<string | null>(MARKET_VIEW_COOKIE, { ...cookieOptions, default: () => null })
  const style = useState<NavStyle>('nav-style', () => isNavStyle(styleCookie.value) ? styleCookie.value : DEFAULT_NAV_STYLE)
  const lastView = useState<string>('nav-market-view', () => marketLinkTarget(viewCookie.value))

  const navStyle = computed<NavStyle>({
    get: () => style.value,
    set: (value) => {
      style.value = value
      styleCookie.value = value
    }
  })
  const marketTarget = computed(() => lastView.value)

  function rememberMarketView(path: string) {
    const target = marketLinkTarget(path)
    if (lastView.value === target && viewCookie.value === target) return
    lastView.value = target
    viewCookie.value = target
  }

  return { navStyle, marketTarget, rememberMarketView }
}
