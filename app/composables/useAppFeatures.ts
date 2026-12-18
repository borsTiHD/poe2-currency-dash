import type { AppConfigResponse } from '~~/shared/types/poe'
import { DEFAULT_EXCHANGE_PROVIDER } from '~~/shared/types/constants'

export function useAppFeatures() {
  const { data, pending } = useFetch<AppConfigResponse>('/api/config', {
    key: 'app-config',
    default: () => ({
      exchangeProvider: DEFAULT_EXCHANGE_PROVIDER,
      demoEnabled: true,
      tradeEnabled: true,
      tradeSearchEnabled: true,
      serverInfoEnabled: true
    })
  })
  const config = computed<AppConfigResponse>(() => data.value ?? {
    exchangeProvider: DEFAULT_EXCHANGE_PROVIDER,
    demoEnabled: true,
    tradeEnabled: true,
    tradeSearchEnabled: true,
    serverInfoEnabled: true
  })
  return {
    config,
    loaded: computed(() => !pending.value),
    exchangeProvider: computed(() => config.value.exchangeProvider),
    tradeEnabled: computed(() => config.value.tradeEnabled),
    tradeSearchEnabled: computed(() => config.value.tradeSearchEnabled),
    serverInfoEnabled: computed(() => config.value.serverInfoEnabled)
  }
}
