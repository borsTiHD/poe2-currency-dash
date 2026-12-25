import type { AdminTrackedItemsResponse } from '~~/shared/types/poe'

/** How often a page asks whether the price of a just changed tracked item has arrived. */
export const TRACKED_ITEM_POLL_MS = 3000
/** The server looks for due retries now and then, not at the exact time. */
const RETRY_GRACE_MS = 15_000

/** Time until the admin page asks for the price requests again, null while nothing is going to happen soon. */
export function trackedPriceUpdateDelay(state: Pick<AdminTrackedItemsResponse, 'refreshing' | 'retries'>, now: number): number | null {
  if (state.refreshing.length) return TRACKED_ITEM_POLL_MS
  if (!state.retries.length) return null
  const nextRetryAt = Math.min(...state.retries.map(retry => retry.nextRetryAt))
  return Math.max(0, nextRetryAt - now) + RETRY_GRACE_MS
}
