import { PREFERENCE_COOKIE_MAX_AGE } from '~/utils/navigation'

/** Whether item cards only show what is searched. A cookie like the other display preferences, shared by all cards. */
export function useItemCardPreference() {
  const cookie = useCookie<string | null>('poe2-dashboard:item-card', { maxAge: PREFERENCE_COOKIE_MAX_AGE, sameSite: 'lax', path: '/', default: () => null })
  const state = useState<boolean>('item-card-searched-only', () => cookie.value === 'searched')

  const searchedOnly = computed<boolean>({
    get: () => state.value,
    set: (value) => {
      state.value = value
      cookie.value = value ? 'searched' : null
    }
  })
  return { searchedOnly }
}
