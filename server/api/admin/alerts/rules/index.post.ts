import type { AdminAlertRulesResponse } from '~~/shared/types/poe'
import { readAdminBody } from '~~/server/utils/adminRequest'
import { createAlertRule } from '~~/server/utils/adminAlertRules'

export default defineEventHandler(async (event): Promise<AdminAlertRulesResponse> => {
  return await createAlertRule(await readAdminBody(event))
})
