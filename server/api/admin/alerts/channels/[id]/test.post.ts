import type { AlertChannelTestResponse } from '~~/shared/types/poe'
import { testAlertChannel } from '~~/server/utils/adminAlertRules'
import { readAdminBody } from '~~/server/utils/adminRequest'

export default defineEventHandler(async (event): Promise<AlertChannelTestResponse> => {
  await readAdminBody(event)
  return await testAlertChannel(getRouterParam(event, 'id', { decode: true }) ?? '')
})
