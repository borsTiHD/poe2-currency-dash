import type { AdminTrackedItemsResponse } from '~~/shared/types/poe'
import { readAdminBody } from '~~/server/utils/adminRequest'
import { createTrackedItem } from '~~/server/utils/adminTrackedItems'

export default defineEventHandler(async (event): Promise<AdminTrackedItemsResponse> => {
  return await createTrackedItem(await readAdminBody(event))
})
