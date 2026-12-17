import type { AppConfigResponse } from '~~/shared/types/poe'

export function useAppFeatures() {
  const { data, pending } = useFetch<AppConfigResponse>('/api/config', {
    key: 'app-config',
    default: () => ({
      demoEnabled: true,
      tradeEnabled: true,
      tradeSearchEnabled: true,
      serverInfoEnabled: true
    })
  })
  const config = computed<AppConfigResponse>(() => data.value ?? {
    demoEnabled: true,
    tradeEnabled: true,
    tradeSearchEnabled: true,
    serverInfoEnabled: true
  })
  return {
    config,
    loaded: computed(() => !pending.value),
    tradeEnabled: computed(() => config.value.tradeEnabled),
    tradeSearchEnabled: computed(() => config.value.tradeSearchEnabled),
    serverInfoEnabled: computed(() => config.value.serverInfoEnabled)
  }
}
