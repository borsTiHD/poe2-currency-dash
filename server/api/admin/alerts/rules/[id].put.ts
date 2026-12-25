import type { AdminAlertRulesResponse } from '~~/shared/types/poe'
import { readAdminBody } from '~~/server/utils/adminRequest'
import { updateAlertRule } from '~~/server/utils/adminAlertRules'

export default defineEventHandler(async (event): Promise<AdminAlertRulesResponse> => {
  const body = await readAdminBody(event)
  return await updateAlertRule(getRouterParam(event, 'id', { decode: true }) ?? '', body)
})
