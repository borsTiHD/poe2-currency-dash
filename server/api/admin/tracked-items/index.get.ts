import type { AdminTrackedItemsResponse } from '~~/shared/types/poe'
import { assertAdminRead } from '~~/server/utils/adminRequest'
import { readAdminTrackedItems } from '~~/server/utils/adminTrackedItems'

export default defineEventHandler(async (event): Promise<AdminTrackedItemsResponse> => {
  await assertAdminRead(event)
  return await readAdminTrackedItems()
})
