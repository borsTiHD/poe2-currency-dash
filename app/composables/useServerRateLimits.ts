import type { RateLimitStatusResponse } from '~~/shared/types/poe'
import { isLoginRequiredError } from '~/utils/adminAccess'
import { RATE_LIMIT_REFRESH_MS, remainingMs } from '~/utils/rateLimits'

/**
 * Polls /api/server-info/rate-limits every RATE_LIMIT_REFRESH_MS while the tab is visible and
 * keeps a one-second clock so countdowns tick between refreshes. Call once per page.
 */
export function useServerRateLimits() {
  const receivedAt = ref(0)
  const now = ref(Date.now())
  const mounted = ref(false)
  const { data, error, pending, refresh } = useFetch<RateLimitStatusResponse>('/api/server-info/rate-limits', {
    key: 'server-rate-limits',
    server: false,
    onResponse() {
      receivedAt.value = Date.now()
    }
  })

  let refreshTimer: ReturnType<typeof setInterval> | null = null
  let clockTimer: ReturnType<typeof setInterval> | null = null

  function refreshIfVisible() {
    if (isLoginRequiredError(error.value)) return
    if (document.visibilityState === 'visible') void refresh()
  }

  onMounted(() => {
    mounted.value = true
    refreshTimer = setInterval(refreshIfVisible, RATE_LIMIT_REFRESH_MS)
    clockTimer = setInterval(() => {
      now.value = Date.now()
    }, 1000)
    document.addEventListener('visibilitychange', refreshIfVisible)
  })

  onBeforeUnmount(() => {
    if (refreshTimer) clearInterval(refreshTimer)
    if (clockTimer) clearInterval(clockTimer)
    document.removeEventListener('visibilitychange', refreshIfVisible)
  })

  /** Server time now, derived from the response time so client clock skew does not matter. */
  const serverNow = computed(() => data.value ? data.value.generatedAt + (now.value - receivedAt.value) : now.value)

  function remaining(until: number | null): number {
    if (!data.value) return 0
    return remainingMs(until, data.value.generatedAt, receivedAt.value, now.value)
  }

  return {
    data,
    error,
    loading: computed(() => mounted.value && pending.value),
    refresh,
    receivedAt,
    now,
    serverNow,
    remaining
  }
}

export type ServerRateLimitsState = ReturnType<typeof useServerRateLimits>
