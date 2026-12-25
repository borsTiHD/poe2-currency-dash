import type { TrackedItemsResponse } from '~~/shared/types/poe'
import { nextIntervalStart } from '~~/server/utils/schedulerSchedule'
import { loadTrackedItemsConfig, resolveTradeEnabled, resolveTradeItemIntervalMinutes } from '~~/server/utils/tradeConfig'
import { readRefreshingTrackedItems } from '~~/server/utils/tradeItemRefresh'

export default defineEventHandler(async (): Promise<TrackedItemsResponse> => {
  if (!resolveTradeEnabled()) return { items: [], refreshing: [], nextRunAt: null }
  const { items } = await loadTrackedItemsConfig()
  const refreshing = new Set(readRefreshingTrackedItems())
  return {
    items,
    refreshing: items.flatMap(item => refreshing.has(item.id) ? [item.id] : []),
    nextRunAt: nextIntervalStart(Date.now(), resolveTradeItemIntervalMinutes())
  }
})
