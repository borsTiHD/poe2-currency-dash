import type { ExchangeOverviewResponse, ExchangeProviderName, ExchangeType, PoeLeague } from '~~/shared/types/poe'

export interface ExchangeProvider {
  readonly name: ExchangeProviderName
  fetchLeagues(): Promise<PoeLeague[]>
  fetchExchange(league: string, type: ExchangeType): Promise<ExchangeOverviewResponse>
}
