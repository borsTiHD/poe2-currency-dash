import type {
  AppConfigResponse,
  ExchangeApiResponse,
  ExchangeType,
  HistoryApiResponse,
  ItemListEntry,
  ItemListResponse,
  MarketApiItem,
  MarketApiResponse,
  MarketCategoryInfo,
  MarketReference,
  MoversApiResponse,
  PoeLeague
} from '~~/shared/types/poe'
import {
  DEFAULT_EXCHANGE_CACHE_MINUTES,
  DEFAULT_SNAPSHOT_INTERVAL_MINUTES,
  DEFAULT_TRADE_ITEM_INTERVAL_MINUTES,
  DEFAULT_TRADE_PRICE_METHOD,
  DEFAULT_TRADE_PRICE_SAMPLE_SIZE,
  DEFAULT_TRADE_MIN_LISTING_AGE_SECONDS,
  EXCHANGE_TYPES,
  TRACKED_ITEMS_TYPE,
  isChangeRangeMode
} from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS } from '~~/shared/utils/typicalCurrencies'
import {
  buildDemoHistoryResponse,
  buildDemoMoversResponse,
  buildDemoSparkline,
  createDemoModel,
  demoBaseFromExchange,
  demoHistoryWindow
} from '~~/shared/utils/demoHistory'
import { demoArbitrage } from './demoArbitrage'
import { DemoApiError } from './errors'
import { demoRateLimits, demoServerInfo } from './demoServerInfo'
import { demoTrackedItems, demoTrackedItemsExchange, demoTradeSearch } from './demoTrade'
import { demoFixtureIndex, loadDemoFixtureCategory } from './fixture'

export { DemoApiError }

const SPARKLINE_WINDOW_HOURS = 168

export function demoAppConfig(): AppConfigResponse {
  return {
    exchangeProvider: demoFixtureIndex.provider,
    demoEnabled: true,
    tradeEnabled: true,
    tradeSearchEnabled: true,
    tradeIntervalMinutes: DEFAULT_TRADE_ITEM_INTERVAL_MINUTES,
    tradePriceMethod: DEFAULT_TRADE_PRICE_METHOD,
    tradePriceSampleSize: DEFAULT_TRADE_PRICE_SAMPLE_SIZE,
    tradeMinListingAgeSeconds: DEFAULT_TRADE_MIN_LISTING_AGE_SECONDS,
    serverInfoEnabled: true,
    serverInfoAccess: 'public',
    gggExchangeEnabled: true,
    exchangeCacheMinutes: DEFAULT_EXCHANGE_CACHE_MINUTES,
    recording: {
      leagues: [demoFixtureIndex.league.name],
      types: [...demoFixtureIndex.types, TRACKED_ITEMS_TYPE].filter((type, index, all) => all.indexOf(type) === index),
      weekCovered: {},
      autoLeague: false,
      intervalMinutes: DEFAULT_SNAPSHOT_INTERVAL_MINUTES
    }
  }
}

export function demoLeagues(): PoeLeague[] {
  return [demoFixtureIndex.league]
}

/**
 * Static counterpart of /api/exchange for the demo build: fixture prices are the
 * "current" values and the 7d sparklines come from the same seeded demo model as
 * the client-side demo history, so all ranges tell one consistent story.
 * TrackedItems are served from the demo profiles in demoTrade.ts.
 */
export async function demoExchange(league: string, type: string, seed: number, now = Date.now()): Promise<ExchangeApiResponse> {
  if (league !== demoFixtureIndex.league.id) throw new DemoApiError(404, 'Unknown league')
  if (type === TRACKED_ITEMS_TYPE) return await demoTrackedItemsExchange(league, now)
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

export async function demoMovers(query: URLSearchParams, seed: number): Promise<MoversApiResponse> {
  const league = query.get('league') ?? ''
  const type = (query.get('type') ?? 'Currency') as ExchangeType
  const range = query.get('range') ?? '24h'
  if (!isChangeRangeMode(range)) throw new DemoApiError(400, 'Invalid range')
  const exchange = await demoExchange(league, type, seed)
  return buildDemoMoversResponse({ league, type, range, base: demoBaseFromExchange(exchange), seed })
}

const DEMO_INTERVAL_MINUTES = 60

function demoTypicalValues(rates: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const id of TYPICAL_CURRENCY_IDS) {
    const value = rates[id]
    if (typeof value === 'number' && value > 0) out[id] = value
  }
  return out
}

/**
 * Static counterpart of /api/market: every fixture category (plus the demo tracked
 * items) counts as tracked; start values come from the same demo model as movers.
 */
export async function demoMarket(query: URLSearchParams, seed: number, now = Date.now()): Promise<MarketApiResponse> {
  const league = query.get('league') ?? ''
  const range = query.get('range') ?? '24h'
  if (!isChangeRangeMode(range)) throw new DemoApiError(400, 'Invalid range')
  if (league !== demoFixtureIndex.league.id) throw new DemoApiError(404, 'Unknown league')
  const demoTypes = new Set<string>([...demoFixtureIndex.types, TRACKED_ITEMS_TYPE])
  const categories: MarketCategoryInfo[] = []
  const references: Partial<Record<ExchangeType, MarketReference>> = {}
  const items: MarketApiItem[] = []
  for (const type of EXCHANGE_TYPES) {
    if (!demoTypes.has(type)) {
      categories.push({ type, tracked: false, status: 'untracked', latestAt: null, startAt: null, itemCount: 0 })
      continue
    }
    const exchange = await demoExchange(league, type, seed, now)
    const movers = buildDemoMoversResponse({ league, type, range, base: demoBaseFromExchange(exchange), seed, now })
    const names = new Map(exchange.items.map(item => [item.id, item]))
    const endRates = movers.end?.rates ?? demoBaseFromExchange(exchange).rates
    let count = 0
    for (const line of exchange.lines) {
      const value = endRates[line.id] ?? line.primaryValue
      if (!(value > 0)) continue
      const meta = names.get(line.id)
      const startValue = movers.start?.rates[line.id]
      const volume = line.volumePrimaryValue
      items.push({
        type,
        id: line.id,
        name: line.name ?? meta?.name ?? line.id,
        value,
        ...(line.image ?? meta?.image ? { image: line.image ?? meta?.image } : {}),
        ...(line.category ?? meta?.category ? { category: line.category ?? meta?.category } : {}),
        ...(line.baseType ? { baseType: line.baseType } : {}),
        ...(startValue && startValue > 0 ? { startValue } : {}),
        ...(volume && volume > 0 ? { volume } : {}),
        ...(line.listingCount && line.listingCount > 0 ? { listingCount: line.listingCount } : {})
      })
      count++
    }
    references[type] = {
      start: movers.start ? demoTypicalValues(movers.start.rates) : null,
      end: demoTypicalValues(endRates)
    }
    categories.push({
      type,
      tracked: true,
      status: 'ok',
      latestAt: movers.end?.t ?? exchange.fetchedAt,
      startAt: movers.start?.t ?? null,
      itemCount: count
    })
  }
  return { league, range, generatedAt: now, intervalMinutes: DEMO_INTERVAL_MINUTES, categories, references, items }
}

export interface DemoApiContext {
  seed: number
  appVersion: string
}

export async function demoItems(query: URLSearchParams, seed: number, now = Date.now()): Promise<ItemListResponse> {
  const league = query.get('league') ?? ''
  if (league !== demoFixtureIndex.league.id) throw new DemoApiError(404, 'Unknown league')
  const lists = await Promise.all([...demoFixtureIndex.types, TRACKED_ITEMS_TYPE].map(async (type): Promise<ItemListEntry[]> => {
    const exchange = await demoExchange(league, type, seed, now)
    const items = new Map(exchange.items.map(item => [item.id, item]))
    return exchange.lines.map((line) => {
      const name = line.name ?? items.get(line.id)?.name ?? line.id
      const image = line.image ?? items.get(line.id)?.image
      return { type, id: line.id, name, ...(image ? { image } : {}), ...(line.baseType && line.baseType !== name ? { baseType: line.baseType } : {}) }
    })
  }))
  return { league, items: lists.flat() }
}

export async function handleDemoApiRequest(route: string, query: URLSearchParams, context: DemoApiContext): Promise<unknown> {
  const { seed } = context
  switch (route) {
    case 'config':
      return demoAppConfig()
    case 'leagues':
      return demoLeagues()
    case 'exchange':
      return await demoExchange(query.get('league') ?? '', query.get('type') ?? 'Currency', seed)
    case 'history':
      return await demoHistory(query, seed)
    case 'movers':
      return await demoMovers(query, seed)
    case 'market':
      return await demoMarket(query, seed)
    case 'items':
      return await demoItems(query, seed)
    case 'ggg-exchange/arbitrage':
      return await demoArbitrage(query, seed)
    case 'tracked-items':
      return await demoTrackedItems()
    case 'trade/search':
      return await demoTradeSearch(query)
    case 'server-info':
      return await demoServerInfo(context.appVersion)
    case 'server-info/rate-limits':
      return demoRateLimits(seed)
    default:
      throw new DemoApiError(404, 'Not available in the demo build')
  }
}
