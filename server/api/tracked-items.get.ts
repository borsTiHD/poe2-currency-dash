import type { TrackedItemsResponse } from '~~/shared/types/poe'
import { loadTrackedItemsConfig, resolveTradeEnabled } from '~~/server/utils/tradeConfig'

export default defineEventHandler(async (): Promise<TrackedItemsResponse> => {
  if (!resolveTradeEnabled()) return { items: [] }
  const { items } = await loadTrackedItemsConfig()
  return { items }
})
