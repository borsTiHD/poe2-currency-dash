import type { AuthSessionResponse } from '~~/shared/types/poe'
import { readAuthSessionInfo } from '~~/server/utils/authSession'

export default defineEventHandler(async (event): Promise<AuthSessionResponse> => {
  setResponseHeader(event, 'cache-control', 'no-store')
  return await readAuthSessionInfo(event)
})
