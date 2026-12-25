import type { AdminTrackedItemsResponse } from '~~/shared/types/poe'
import { readAdminBody } from '~~/server/utils/adminRequest'
import { updateTrackedItem } from '~~/server/utils/adminTrackedItems'

export default defineEventHandler(async (event): Promise<AdminTrackedItemsResponse> => {
  const body = await readAdminBody(event)
  return await updateTrackedItem(getRouterParam(event, 'id', { decode: true }) ?? '', body)
})
