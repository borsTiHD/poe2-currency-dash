import type { AdminTrackedItemsResponse } from '~~/shared/types/poe'
import { assertAdminWrite } from '~~/server/utils/adminRequest'
import { deleteTrackedItem } from '~~/server/utils/adminTrackedItems'

/** The version comes as a query value: some proxies drop the body of DELETE requests. */
export default defineEventHandler(async (event): Promise<AdminTrackedItemsResponse> => {
  await assertAdminWrite(event)
  return await deleteTrackedItem(getRouterParam(event, 'id', { decode: true }) ?? '', getQuery(event).version)
})
