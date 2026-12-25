import type { AdminAlertRulesResponse } from '~~/shared/types/poe'
import { assertAdminWrite } from '~~/server/utils/adminRequest'
import { deleteAlertRule } from '~~/server/utils/adminAlertRules'

/** The version comes as a query value: some proxies drop the body of DELETE requests. */
export default defineEventHandler(async (event): Promise<AdminAlertRulesResponse> => {
  await assertAdminWrite(event)
  return await deleteAlertRule(getRouterParam(event, 'id', { decode: true }) ?? '', getQuery(event).version)
})
