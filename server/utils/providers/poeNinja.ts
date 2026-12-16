import type { ExchangeOverviewResponse, ExchangeType, PoeLeague } from '~~/shared/types/poe'
import { fetchUpstreamJson } from '~~/server/utils/upstreamFetch'
import type { ExchangeProvider } from '~~/server/utils/providers/types'

const BASE = 'https://poe.ninja/poe2/api/economy'
const USER_AGENT = 'poe2-currency-dash/0.1 (self-hosted dashboard)'
const SPARKLINE_WINDOW_HOURS = 168

export const poeNinjaProvider: ExchangeProvider = {
  name: 'poe.ninja',

  async fetchLeagues(): Promise<PoeLeague[]> {
    const data = await fetchUpstreamJson<PoeLeague[]>(`${BASE}/leagues`, { userAgent: USER_AGENT })
    return Array.isArray(data) ? data.map(l => ({ id: l.id, name: l.name, url: l.url, realm: l.realm })) : []
  },

  async fetchExchange(league: string, type: ExchangeType): Promise<ExchangeOverviewResponse> {
    const url = `${BASE}/exchange/current/overview?league=${encodeURIComponent(league)}&type=${encodeURIComponent(type)}`
    const data = await fetchUpstreamJson<ExchangeOverviewResponse>(url, { userAgent: USER_AGENT })
    if (!data) {
      return { core: { items: [], rates: {}, primary: '' }, lines: [], items: [], sparklineWindowHours: SPARKLINE_WINDOW_HOURS }
    }
    return {
      core: {
        items: data.core?.items ?? [],
        rates: data.core?.rates ?? {},
        primary: data.core?.primary ?? '',
        secondary: data.core?.secondary
      },
      lines: Array.isArray(data.lines) ? data.lines : [],
      items: Array.isArray(data.items) ? data.items : [],
      sparklineWindowHours: SPARKLINE_WINDOW_HOURS
    }
  }
}
