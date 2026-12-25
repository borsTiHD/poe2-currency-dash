import type { AdminAlertRulesResponse } from '~~/shared/types/poe'
import { assertAdminRead } from '~~/server/utils/adminRequest'
import { readAdminAlertRules } from '~~/server/utils/adminAlertRules'

export default defineEventHandler(async (event): Promise<AdminAlertRulesResponse> => {
  await assertAdminRead(event)
  return await readAdminAlertRules()
})
