import type { LocationQuery, LocationQueryRaw } from 'vue-router'

/**
 * Keeps the state of a page in its URL. `read` applies the URL at once for the server render and hydration, then
 * again over the stored settings; from there on (`queryApplied`) the URL follows what `write` returns.
 */
export function useQuerySync({ settingsLoaded, read, write }: {
  settingsLoaded: Ref<boolean>
  read: (query: LocationQuery) => void
  write: () => LocationQueryRaw
}) {
  const route = useRoute()
  const router = useRouter()
  const queryApplied = ref(false)

  read(route.query)
  watch(settingsLoaded, (loaded) => {
    if (!loaded || queryApplied.value) return
    read(route.query)
    queryApplied.value = true
  })

  watch(() => queryApplied.value ? write() : null, (query) => {
    if (query) router.replace({ query })
  })

  return { queryApplied }
}
