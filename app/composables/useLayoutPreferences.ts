import { PREFERENCE_COOKIE_MAX_AGE } from '~/utils/navigation'
import {
  HIDDEN_COLUMNS_COOKIE,
  HIDDEN_NAV_COOKIE,
  HIDDEN_SECTIONS_COOKIE,
  HINTS_COOKIE,
  HINTS_HIDDEN_VALUE,
  columnKey,
  hiddenColumnsOf,
  hiddenSectionsOf,
  isNavPathHideable,
  parseHiddenColumns,
  parseHiddenNav,
  parseHiddenSections,
  sectionKey,
  serializeKeyList,
  setColumnHidden,
  setSectionHidden,
  showAllSections,
  toggleKey,
  type LayoutPage,
  type LayoutTable
} from '~/utils/layoutSections'

const cookieOptions = { maxAge: PREFERENCE_COOKIE_MAX_AGE, sameSite: 'lax' as const, path: '/' }

/** Cookie-backed key list shared via `useState` (SSR renders the stored layout without a flash). */
function useKeyListPreference(cookieName: string, stateKey: string, parse: (value: unknown) => string[]) {
  const cookie = useCookie<string | null>(cookieName, { ...cookieOptions, default: () => null })
  const state = useState<string[]>(stateKey, () => parse(cookie.value))
  function commit(next: string[]) {
    if (next === state.value) return
    state.value = next
    cookie.value = next.length ? serializeKeyList(next) : null
  }
  return { state, commit }
}

/**
 * Layout preferences: hidden page sections, hidden explanatory texts, hidden header
 * entries and hidden table columns. Stored in cookies (not localStorage) so the server
 * renders the reduced layout directly and nothing flashes in before hydration.
 */
export function useLayoutPreferences() {
  const sections = useKeyListPreference(HIDDEN_SECTIONS_COOKIE, 'layout-hidden-sections', parseHiddenSections)
  const nav = useKeyListPreference(HIDDEN_NAV_COOKIE, 'layout-hidden-nav', parseHiddenNav)
  const columns = useKeyListPreference(HIDDEN_COLUMNS_COOKIE, 'layout-hidden-columns', parseHiddenColumns)

  const hintsCookie = useCookie<string | null>(HINTS_COOKIE, { ...cookieOptions, default: () => null })
  const hintsHidden = useState<boolean>('layout-hints-hidden', () => hintsCookie.value === HINTS_HIDDEN_VALUE)

  function isHidden(page: LayoutPage, id: string): boolean {
    return sections.state.value.includes(sectionKey(page, id))
  }

  function setHidden(page: LayoutPage, id: string, value: boolean) {
    sections.commit(setSectionHidden(sections.state.value, page, id, value))
  }

  function showAll(page: LayoutPage) {
    sections.commit(showAllSections(sections.state.value, page))
  }

  function hiddenSections(page: LayoutPage) {
    return computed(() => hiddenSectionsOf(sections.state.value, page))
  }

  const showHints = computed<boolean>({
    get: () => !hintsHidden.value,
    set: (value) => {
      hintsHidden.value = !value
      hintsCookie.value = value ? null : HINTS_HIDDEN_VALUE
    }
  })

  const hiddenNav = computed(() => nav.state.value)

  function setNavHidden(path: string, value: boolean) {
    if (!isNavPathHideable(path)) return
    nav.commit(toggleKey(nav.state.value, path, value))
  }

  function isColumnHidden(table: LayoutTable, column: string): boolean {
    return columns.state.value.includes(columnKey(table, column))
  }

  function setColumnVisibility(table: LayoutTable, column: string, visible: boolean) {
    columns.commit(setColumnHidden(columns.state.value, table, column, !visible))
  }

  function hiddenColumns(table: LayoutTable) {
    return computed(() => hiddenColumnsOf(columns.state.value, table))
  }

  return {
    isHidden,
    setHidden,
    showAll,
    hiddenSections,
    showHints,
    hiddenNav,
    setNavHidden,
    isColumnHidden,
    setColumnVisibility,
    hiddenColumns
  }
}
