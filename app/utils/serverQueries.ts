import type { QueryClient } from '@tanstack/vue-query'

/**
 * The server render always shows the loading state, exactly like the first client render, whose cache is empty.
 * Otherwise queries that happen to finish before a component renders end up in the HTML and break hydration.
 */
export function keepQueriesLoading(queryClient: QueryClient) {
  const applyDefaults = queryClient.defaultQueryOptions.bind(queryClient) as (options: object) => object
  const pending = () => new Promise<never>(() => {})
  Object.assign(queryClient, {
    defaultQueryOptions: (options: object) => ({ ...applyDefaults(options), queryFn: pending })
  })
}
