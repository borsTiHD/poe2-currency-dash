import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { keepQueriesLoading } from '~/utils/serverQueries'

export default defineNuxtPlugin((nuxtApp) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Data is already cached server-side (10 min). Keep client staleTime
        // aligned so we don't hammer our own proxy (and thus poe.ninja).
        staleTime: 5 * 60 * 1000,
        // A finite time on the server would keep the client of every request alive that long.
        gcTime: import.meta.server ? Infinity : 30 * 60 * 1000,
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

  if (import.meta.server) keepQueriesLoading(queryClient)

  nuxtApp.vueApp.use(VueQueryPlugin, { queryClient })
})

function getErrorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const maybe = error as { statusCode?: number, status?: number, response?: { status?: number } }
  return maybe.statusCode ?? maybe.status ?? maybe.response?.status
}
