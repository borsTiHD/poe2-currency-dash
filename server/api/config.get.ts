import type { AppConfigResponse } from '~~/shared/types/poe'
import { resolveDemoEnabled } from '~~/server/utils/demoConfig'
import { resolveTradeEnabled, resolveTradeSearchEnabled } from '~~/server/utils/tradeConfig'

export default defineEventHandler((): AppConfigResponse => {
  return {
    demoEnabled: resolveDemoEnabled(),
    tradeEnabled: resolveTradeEnabled(),
    tradeSearchEnabled: resolveTradeEnabled() && resolveTradeSearchEnabled()
  }
})
