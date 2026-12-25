import type { AppConfigResponse } from '~~/shared/types/poe'
import { resolveDemoEnabled } from '~~/server/utils/demoConfig'
import {
  resolveTradeEnabled,
  resolveTradeItemIntervalMinutes,
  resolveTradeMinListingAgeSeconds,
  resolveTradePriceMethod,
  resolveTradePriceSampleSize
} from '~~/server/utils/tradeConfig'
import { resolveServerInfoAccess, resolveServerInfoEnabled } from '~~/server/utils/serverInfoConfig'
import { resolveExchangeProviderName } from '~~/server/utils/providers'
import { resolveCacheLimits } from '~~/server/utils/limits'
import { resolveRecordingInfo } from '~~/server/utils/recording'
import { resolveGggExchangeEnabled } from '~~/server/utils/gggExchange'
import { resolveGggPricesSetting } from '~~/server/utils/gggOverview'

export default defineEventHandler(async (): Promise<AppConfigResponse> => {
  return {
    exchangeProvider: resolveExchangeProviderName(useRuntimeConfig().exchangeProvider),
    demoEnabled: resolveDemoEnabled(),
    tradeEnabled: resolveTradeEnabled(),
    tradeIntervalMinutes: resolveTradeItemIntervalMinutes(),
    tradePriceMethod: resolveTradePriceMethod(),
    tradePriceSampleSize: resolveTradePriceSampleSize(),
    tradeMinListingAgeSeconds: resolveTradeMinListingAgeSeconds(),
    serverInfoEnabled: resolveServerInfoEnabled(),
    serverInfoAccess: resolveServerInfoAccess(),
    gggExchangeEnabled: resolveGggExchangeEnabled(),
    gggPrices: resolveGggPricesSetting() === 'active',
    exchangeCacheMinutes: resolveCacheLimits().exchangeSeconds / 60,
    recording: await resolveRecordingInfo()
  }
})
