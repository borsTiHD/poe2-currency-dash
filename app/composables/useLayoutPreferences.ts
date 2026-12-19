import { PREFERENCE_COOKIE_MAX_AGE } from '~/utils/navigation'
import {
  HIDDEN_SECTIONS_COOKIE,
  hiddenSectionsOf,
  parseHiddenSections,
  sectionKey,
  serializeHiddenSections,
  setSectionHidden,
  showAllSections,
  type LayoutPage
} from '~/utils/layoutSections'

/**
 * Hidden page sections. Stored in a cookie (not localStorage) so the server renders
 * the reduced layout directly and hidden sections do not flash in before hydration.
 */
export function useLayoutPreferences() {
  const cookie = useCookie<string | null>(HIDDEN_SECTIONS_COOKIE, {
    maxAge: PREFERENCE_COOKIE_MAX_AGE,
    sameSite: 'lax',
    path: '/',
    default: () => null
  })
  const hidden = useState<string[]>('layout-hidden-sections', () => parseHiddenSections(cookie.value))

  function commit(next: string[]) {
    if (next === hidden.value) return
    hidden.value = next
    cookie.value = next.length ? serializeHiddenSections(next) : null
  }

  function isHidden(page: LayoutPage, id: string): boolean {
    return hidden.value.includes(sectionKey(page, id))
  }

  function setHidden(page: LayoutPage, id: string, value: boolean) {
    commit(setSectionHidden(hidden.value, page, id, value))
  }

  function showAll(page: LayoutPage) {
    commit(showAllSections(hidden.value, page))
  }

  function hiddenSections(page: LayoutPage) {
    return computed(() => hiddenSectionsOf(hidden.value, page))
  }

  return { isHidden, setHidden, showAll, hiddenSections }
}
