import type { AppConfigResponse } from '~~/shared/types/poe'
import { resolveDemoEnabled } from '~~/server/utils/demoConfig'
import {
  resolveTradeEnabled,
  resolveTradeItemIntervalMinutes,
  resolveTradePriceMethod,
  resolveTradePriceSampleSize,
  resolveTradeSearchEnabled
} from '~~/server/utils/tradeConfig'
import { resolveServerInfoEnabled } from '~~/server/utils/serverInfoConfig'
import { resolveExchangeProviderName } from '~~/server/utils/providers'

export default defineEventHandler((): AppConfigResponse => {
  return {
    exchangeProvider: resolveExchangeProviderName(useRuntimeConfig().exchangeProvider),
    demoEnabled: resolveDemoEnabled(),
    tradeEnabled: resolveTradeEnabled(),
    tradeSearchEnabled: resolveTradeEnabled() && resolveTradeSearchEnabled(),
    tradeIntervalMinutes: resolveTradeItemIntervalMinutes(),
    tradePriceMethod: resolveTradePriceMethod(),
    tradePriceSampleSize: resolveTradePriceSampleSize(),
    serverInfoEnabled: resolveServerInfoEnabled()
  }
})
