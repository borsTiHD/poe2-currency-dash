import type { AppConfigResponse } from '~~/shared/types/poe'
import { resolveDemoEnabled } from '~~/server/utils/demoConfig'

export default defineEventHandler((): AppConfigResponse => {
  return { demoEnabled: resolveDemoEnabled() }
})
