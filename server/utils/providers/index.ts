import type { ExchangeProviderName } from '~~/shared/types/poe'
import { DEFAULT_EXCHANGE_PROVIDER, isExchangeProvider } from '~~/shared/types/constants'
import { poeNinjaProvider } from '~~/server/utils/providers/poeNinja'
import { poe2scoutProvider } from '~~/server/utils/providers/poe2scout'
import type { ExchangeProvider } from '~~/server/utils/providers/types'
import { serverLog } from '~~/server/utils/serverLog'

const providers: Record<ExchangeProviderName, ExchangeProvider> = {
  'poe.ninja': poeNinjaProvider,
  'poe2scout': poe2scoutProvider
}

const warned = new Set<string>()

export function resolveExchangeProviderName(value: unknown): ExchangeProviderName {
  if (value === undefined || value === null || value === '') return DEFAULT_EXCHANGE_PROVIDER
  if (isExchangeProvider(value)) return value
  if (!warned.has(String(value))) {
    warned.add(String(value))
    serverLog.warn(`[provider] Unknown POE2_EXCHANGE_PROVIDER "${String(value)}", falling back to ${DEFAULT_EXCHANGE_PROVIDER}.`)
  }
  return DEFAULT_EXCHANGE_PROVIDER
}

export function getExchangeProvider(): ExchangeProvider {
  const name = resolveExchangeProviderName(useRuntimeConfig().exchangeProvider)
  return providers[name]
}
