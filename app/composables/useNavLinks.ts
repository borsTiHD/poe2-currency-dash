import { MARKET_NAV_LINKS, PRIMARY_NAV_LINKS, availableNavLinks, isNavLinkActive, type NavLink } from '~/utils/navigation'
import { visibleNavLinks } from '~/utils/layoutSections'

/** Header entries for this visitor: without disabled features and hidden entries (the open page always stays). */
export function useNavLinks() {
  const route = useRoute()
  const { gggExchangeEnabled } = useAppFeatures()
  const { hiddenNav } = useLayoutPreferences()
  const { marketTarget } = useNavPreferences()

  const available = (links: NavLink[]) => availableNavLinks(links, { gggExchange: gggExchangeEnabled.value })
  const visible = (links: NavLink[]) => visibleNavLinks(available(links), hiddenNav.value, link => isNavLinkActive(link, route.path))

  return {
    availableLinks: computed(() => available([...MARKET_NAV_LINKS, ...PRIMARY_NAV_LINKS])),
    marketLinks: computed(() => visible(MARKET_NAV_LINKS)),
    primaryLinks: computed(() => visible(PRIMARY_NAV_LINKS)),
    /** Last used market view, or the overview when that view is hidden or disabled. */
    marketLink: computed(() => available(MARKET_NAV_LINKS).some(link => link.to === marketTarget.value) && !hiddenNav.value.includes(marketTarget.value)
      ? marketTarget.value
      : '/')
  }
}
