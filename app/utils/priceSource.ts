import { GGG_EXCHANGE_SOURCE_NAME } from '~~/shared/types/constants'
import type { ExchangeApiResponse } from '~~/shared/types/poe'

type PricedExchange = Pick<ExchangeApiResponse, 'provider' | 'priceSource' | 'fetchedAt' | 'pricesUntil'>

/** Name of the source behind the prices of an exchange response; `fallback` = configured provider while nothing is loaded. */
export function priceSourceName(exchange: PricedExchange | null | undefined, fallback: string): string {
  if (!exchange) return fallback
  return exchange.priceSource === 'ggg' ? GGG_EXCHANGE_SOURCE_NAME : exchange.provider
}

export function isGggPriceSource(name: string): boolean {
  return name === GGG_EXCHANGE_SOURCE_NAME
}

/** Time the prices stand for: end of the newest exchange hour, else when the provider was asked. */
export function pricesAsOf(exchange: PricedExchange): number {
  return exchange.pricesUntil ?? exchange.fetchedAt
}
