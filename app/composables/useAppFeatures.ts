import type { AppConfigResponse } from '~~/shared/types/poe'
import {
  DEFAULT_EXCHANGE_CACHE_MINUTES,
  DEFAULT_EXCHANGE_PROVIDER,
  DEFAULT_TRADE_ITEM_INTERVAL_MINUTES,
  DEFAULT_TRADE_PRICE_METHOD,
  DEFAULT_TRADE_PRICE_SAMPLE_SIZE,
  DEFAULT_TRADE_MIN_LISTING_AGE_SECONDS,
  DEFAULT_SNAPSHOT_INTERVAL_MINUTES
} from '~~/shared/types/constants'

function defaultConfig(): AppConfigResponse {
  return {
    exchangeProvider: DEFAULT_EXCHANGE_PROVIDER,
    demoEnabled: true,
    tradeEnabled: true,
    tradeSearchEnabled: true,
    tradeIntervalMinutes: DEFAULT_TRADE_ITEM_INTERVAL_MINUTES,
    tradePriceMethod: DEFAULT_TRADE_PRICE_METHOD,
    tradePriceSampleSize: DEFAULT_TRADE_PRICE_SAMPLE_SIZE,
    tradeMinListingAgeSeconds: DEFAULT_TRADE_MIN_LISTING_AGE_SECONDS,
    serverInfoEnabled: true,
    gggExchangeEnabled: false,
    exchangeCacheMinutes: DEFAULT_EXCHANGE_CACHE_MINUTES,
    recording: { leagues: null, types: [], weekCovered: {}, autoLeague: true, intervalMinutes: DEFAULT_SNAPSHOT_INTERVAL_MINUTES }
  }
}

export function useAppFeatures() {
  const { data, pending } = useFetch<AppConfigResponse>('/api/config', {
    key: 'app-config',
    default: defaultConfig
  })
  const config = computed<AppConfigResponse>(() => data.value ?? defaultConfig())
  return {
    config,
    loaded: computed(() => !pending.value),
    exchangeProvider: computed(() => config.value.exchangeProvider),
    tradeEnabled: computed(() => config.value.tradeEnabled),
    tradeSearchEnabled: computed(() => config.value.tradeSearchEnabled),
    tradeIntervalMinutes: computed(() => config.value.tradeIntervalMinutes),
    tradePriceMethod: computed(() => config.value.tradePriceMethod),
    tradePriceSampleSize: computed(() => config.value.tradePriceSampleSize),
    tradeMinListingAgeSeconds: computed(() => config.value.tradeMinListingAgeSeconds),
    serverInfoEnabled: computed(() => config.value.serverInfoEnabled),
    gggExchangeEnabled: computed(() => config.value.gggExchangeEnabled),
    exchangeCacheMinutes: computed(() => config.value.exchangeCacheMinutes)
  }
}
