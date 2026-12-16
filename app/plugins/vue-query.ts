import { QueryClient, VueQueryPlugin, dehydrate, hydrate } from '@tanstack/vue-query'
import type { DehydratedState } from '@tanstack/vue-query'

export default defineNuxtPlugin((nuxtApp) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Data is already cached server-side (10 min). Keep client staleTime
        // aligned so we don't hammer our own proxy (and thus poe.ninja).
        staleTime: 5 * 60 * 1000,
        gcTime: 30 * 60 * 1000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        // Defensive retry: never spam on rate limit / 4xx.
        retry: (failureCount, error) => {
          const status = getErrorStatus(error)
          if (status === 429 || (status !== undefined && status >= 400 && status < 500)) return false
          return failureCount < 2
        },
        retryDelay: attempt => Math.min(30000, 1000 * 2 ** attempt)
      }
    }
  })

  nuxtApp.vueApp.use(VueQueryPlugin, { queryClient })

  // SSR hydration so server-prefetched queries (if any) are reused.
  const vueQueryState = useState<DehydratedState | null>('vue-query')

  if (import.meta.server) {
    nuxtApp.hooks.hook('app:rendered', () => {
      vueQueryState.value = dehydrate(queryClient)
    })
  }

  if (import.meta.client) {
    nuxtApp.hooks.hook('app:created', () => {
      if (vueQueryState.value) {
        hydrate(queryClient, vueQueryState.value)
      }
    })
  }
})

function getErrorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const maybe = error as { statusCode?: number, status?: number, response?: { status?: number } }
  return maybe.statusCode ?? maybe.status ?? maybe.response?.status
}
