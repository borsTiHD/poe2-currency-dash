import type { AppConfigResponse } from '~~/shared/types/poe'
import { resolveDemoEnabled } from '~~/server/utils/demoConfig'
import { resolveTradeEnabled, resolveTradeSearchEnabled } from '~~/server/utils/tradeConfig'
import { resolveServerInfoEnabled } from '~~/server/utils/serverInfoConfig'

export default defineEventHandler((): AppConfigResponse => {
  return {
    demoEnabled: resolveDemoEnabled(),
    tradeEnabled: resolveTradeEnabled(),
    tradeSearchEnabled: resolveTradeEnabled() && resolveTradeSearchEnabled(),
    serverInfoEnabled: resolveServerInfoEnabled()
  }
})
