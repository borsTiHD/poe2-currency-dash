import { describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { QueryClient, useQueries, useQuery } from '@tanstack/vue-query'
import { keepQueriesLoading } from '~/utils/serverQueries'

const settle = () => new Promise(resolve => setTimeout(resolve, 5))

describe('keepQueriesLoading', () => {
  it('leaves enabled queries loading without fetching and disabled ones idle', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })
    keepQueriesLoading(client)
    const fetcher = vi.fn(async () => 'data')
    const league = ref('Rise')
    const scope = effectScope()
    const { single, disabled, many } = scope.run(() => ({
      single: useQuery({ queryKey: ['single', league], queryFn: fetcher }, client),
      disabled: useQuery({ queryKey: ['disabled'], queryFn: fetcher, enabled: false }, client),
      many: useQueries({ queries: [{ queryKey: ['many'], queryFn: fetcher }] }, client)
    }))!
    await settle()
    league.value = 'Standard'
    await settle()

    expect(fetcher).not.toHaveBeenCalled()
    expect([single.isLoading.value, single.data.value]).toEqual([true, undefined])
    expect(disabled.isLoading.value).toBe(false)
    expect(many.value[0]?.isLoading).toBe(true)
    scope.stop()
  })
})
