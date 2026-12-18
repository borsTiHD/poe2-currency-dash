import type { AppConfigResponse, ExchangeApiResponse, ExchangeType, HistoryApiResponse, PoeLeague } from '~~/shared/types/poe'
import {
  DEFAULT_TRADE_ITEM_INTERVAL_MINUTES,
  DEFAULT_TRADE_PRICE_METHOD,
  DEFAULT_TRADE_PRICE_SAMPLE_SIZE
} from '~~/shared/types/constants'
import {
  buildDemoHistoryResponse,
  buildDemoSparkline,
  createDemoModel,
  demoBaseFromExchange,
  demoHistoryWindow
} from '~~/shared/utils/demoHistory'
import { demoFixtureIndex, loadDemoFixtureCategory } from './fixture'

const SPARKLINE_WINDOW_HOURS = 168

export class DemoApiError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message)
  }
}

export function demoAppConfig(): AppConfigResponse {
  return {
    exchangeProvider: demoFixtureIndex.provider,
    demoEnabled: true,
    tradeEnabled: false,
    tradeSearchEnabled: false,
    tradeIntervalMinutes: DEFAULT_TRADE_ITEM_INTERVAL_MINUTES,
    tradePriceMethod: DEFAULT_TRADE_PRICE_METHOD,
    tradePriceSampleSize: DEFAULT_TRADE_PRICE_SAMPLE_SIZE,
    serverInfoEnabled: false
  }
}

export function demoLeagues(): PoeLeague[] {
  return [demoFixtureIndex.league]
}

/**
 * Static counterpart of /api/exchange for the demo build: fixture prices are the
 * "current" values and the 7d sparklines come from the same seeded demo model as
 * the client-side demo history, so all ranges tell one consistent story.
 */
export async function demoExchange(league: string, type: string, seed: number, now = Date.now()): Promise<ExchangeApiResponse> {
  if (league !== demoFixtureIndex.league.id) throw new DemoApiError(404, 'Unknown league')
  const category = await loadDemoFixtureCategory(type)
  if (!category) throw new DemoApiError(404, 'Category is not part of the demo data')
  const model = createDemoModel(demoBaseFromExchange(category), seed, demoHistoryWindow(now).to)
  return {
    league,
    type: category.type,
    fetchedAt: demoHistoryWindow(now).to,
    source: 'cache',
    provider: demoFixtureIndex.provider,
    sparklineWindowHours: SPARKLINE_WINDOW_HOURS,
    core: category.core,
    items: category.items,
    lines: category.lines.map(line => ({ ...line, sparkline: buildDemoSparkline(model, line.id, now) }))
  }
}

export async function demoHistory(query: URLSearchParams, seed: number): Promise<HistoryApiResponse> {
  const league = query.get('league') ?? ''
  const type = (query.get('type') ?? 'Currency') as ExchangeType
  const target = query.get('target') ?? ''
  if (!target) throw new DemoApiError(400, 'Missing target')
  const exchange = await demoExchange(league, type, seed)
  const since = Number(query.get('since'))
  return buildDemoHistoryResponse({
    league,
    type,
    target,
    ids: (query.get('ids') ?? '').split(',').map(id => id.trim()).filter(Boolean),
    base: demoBaseFromExchange(exchange),
    seed,
    since: Number.isFinite(since) && since > 0 ? since : undefined,
    metaOnly: query.get('metaOnly') === '1'
  })
}

export async function handleDemoApiRequest(route: string, query: URLSearchParams, seed: number): Promise<unknown> {
  switch (route) {
    case 'config':
      return demoAppConfig()
    case 'leagues':
      return demoLeagues()
    case 'exchange':
      return await demoExchange(query.get('league') ?? '', query.get('type') ?? 'Currency', seed)
    case 'history':
      return await demoHistory(query, seed)
    default:
      throw new DemoApiError(404, 'Not available in the demo build')
  }
}
