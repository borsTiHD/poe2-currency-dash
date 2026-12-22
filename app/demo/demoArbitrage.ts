import type { ExchangeLine, ExchangeType, GggArbitrageCurrency, GggArbitrageResponse, GggArbitrageWindow } from '~~/shared/types/poe'
import { MARKET_EXCHANGE_TYPES } from '~~/shared/types/constants'
import { createDemoModel, demoBaseFromExchange, demoHash, demoHistoryWindow, demoRandom } from '~~/shared/utils/demoHistory'
import type { DemoModel } from '~~/shared/utils/demoHistory'
import {
  GGG_ARBITRAGE_CURRENCIES,
  GGG_ARBITRAGE_WINDOWS,
  buildGggArbitrage,
  gggArbitrageSince
} from '~~/shared/utils/gggArbitrage'
import type { GggArbitrageIndexes } from '~~/shared/utils/gggArbitrage'
import { GGG_HOUR_MS } from '~~/shared/utils/gggItemSeries'
import type { GggHourRow } from '~~/shared/utils/gggItemSeries'
import { DemoApiError } from './errors'
import { demoFixtureIndex, loadDemoFixtureCategory } from './fixture'

const REFS: GggArbitrageIndexes = { exalted: 0, divine: 1, chaos: 2 }
/** Lines below this hourly volume (in the provider's primary currency) would never pass the page's filters. */
const MIN_LINE_VOLUME = 1
/** Typical log distance of the average rates per currency: like in the real data, items look cheap in Exalted. */
const CURRENCY_BIAS: Record<GggArbitrageCurrency, number> = { exalted: -0.1, divine: 0.02, chaos: 0 }

interface DemoItem {
  type: ExchangeType
  line: ExchangeLine
}

/** One market pair: `volume` in the primary currency per hour, `value` = primary currency per 1 unit. */
interface DemoWay {
  self: number
  partner: number
  volume: number
  selfValue: (t: number) => number
  partnerValue: (t: number) => number
  bias: number
  amplitude: number
  periodHours: number
  phase: number
  span: number
  itemStock: number
  currencyStock: number
  jump: number
  random: () => number
}

interface DemoMarket {
  items: DemoItem[]
  ways: DemoWay[]
  /** Generated hours, oldest first; extended into the past when a longer window needs them. */
  hours: GggHourRow[]
}

function pairRow(way: DemoWay, hour: number, latestHour: number): number[] {
  const { random } = way
  const wave = way.amplitude * Math.sin(2 * Math.PI * hour / (way.periodHours * GGG_HOUR_MS) + way.phase)
  const noise = (random() - 0.5) * 0.03
  const jump = hour === latestHour ? way.jump : 1
  const rate = way.selfValue(hour) / way.partnerValue(hour) * Math.exp(way.bias + wave + noise) * jump
  const expected = way.volume / way.selfValue(hour) * (0.5 + random())
  const units = Math.floor(expected + random())
  const spread = Math.sqrt(1 + (way.span - 1) * (0.5 + random() / 2))
  const typical = Math.max(1, expected)
  const itemStock = Math.round(typical * way.itemStock)
  const currencyStock = Math.round(Math.max(1, typical * rate) * way.currencyStock)
  return [
    way.self, way.partner, units, units * rate,
    1, rate / spread, 1, rate * spread,
    itemStock, currencyStock, Math.round(itemStock * 1.4), Math.round(currencyStock * 1.4)
  ]
}

function itemWays(item: DemoItem, self: number, model: DemoModel, currencies: DemoModel, seed: number): DemoWay[] {
  return GGG_ARBITRAGE_CURRENCIES.map((currency) => {
    const random = demoRandom((demoHash(`${item.type}:${item.line.id}|${currency}`) ^ seed) >>> 0)
    const outlier = random() < 0.12 ? (random() - 0.5) * 0.5 : 0
    return {
      self,
      partner: REFS[currency],
      volume: (item.line.volumePrimaryValue ?? 0) * (0.2 + random() * 0.6),
      selfValue: t => model.rateAt(item.line.id, t),
      partnerValue: t => currencies.rateAt(currency, t),
      bias: CURRENCY_BIAS[currency] + (random() - 0.5) * 0.12 + outlier,
      amplitude: random() * 0.05,
      periodHours: 10 + random() * 40,
      phase: random() * Math.PI * 2,
      span: 1 + random() ** 2 * 3,
      itemStock: random() < 0.05 ? 0 : 1 + random() * 8,
      currencyStock: random() < 0.02 ? 0 : 1 + random() * 8,
      jump: random() < 0.02 ? 1.8 : 1,
      random
    }
  })
}

function mainWays(currencies: DemoModel, volumes: Record<string, number>, seed: number): DemoWay[] {
  const pairs: Array<[GggArbitrageCurrency, GggArbitrageCurrency, number]> = [['divine', 'exalted', 0], ['divine', 'chaos', 0.02], ['chaos', 'exalted', -0.03]]
  return pairs.map(([self, partner, bias]) => {
    const random = demoRandom((demoHash(`${self}|${partner}`) ^ seed) >>> 0)
    return {
      self: REFS[self],
      partner: REFS[partner],
      volume: Math.max(2000, volumes[partner] ?? 0),
      selfValue: t => currencies.rateAt(self, t),
      partnerValue: t => currencies.rateAt(partner, t),
      bias,
      amplitude: 0.01,
      periodHours: 20 + random() * 20,
      phase: random() * Math.PI * 2,
      span: 1.1,
      itemStock: 4,
      currencyStock: 4,
      jump: 1,
      random
    }
  })
}

async function createMarket(seed: number, latestHour: number): Promise<DemoMarket> {
  const anchor = latestHour + GGG_HOUR_MS
  const currency = await loadDemoFixtureCategory('Currency')
  if (!currency) throw new DemoApiError(404, 'Category is not part of the demo data')
  const currencyBase = demoBaseFromExchange(currency)
  const currencies = createDemoModel(currencyBase, seed, anchor)
  const ways = mainWays(currencies, currencyBase.volumes ?? {}, seed)
  const items: DemoItem[] = []
  const firstItem = GGG_ARBITRAGE_CURRENCIES.length
  for (const type of MARKET_EXCHANGE_TYPES) {
    const category = await loadDemoFixtureCategory(type)
    if (!category) continue
    const model = createDemoModel(demoBaseFromExchange(category), seed, anchor)
    for (const line of category.lines) {
      if (line.id in REFS || (line.volumePrimaryValue ?? 0) < MIN_LINE_VOLUME) continue
      const item = { type, line }
      ways.push(...itemWays(item, firstItem + items.length, model, currencies, seed))
      items.push(item)
    }
  }
  return { items, ways, hours: [] }
}

/** Newest hour first, so the random numbers of an hour do not depend on the requested window. */
function hoursSince(market: DemoMarket, since: number, latestHour: number): GggHourRow[] {
  const added: GggHourRow[] = []
  for (let hour = (market.hours[0]?.hour ?? latestHour + GGG_HOUR_MS) - GGG_HOUR_MS; hour >= since; hour -= GGG_HOUR_MS) {
    added.push({ hour, pairs: market.ways.map(way => pairRow(way, hour, latestHour)) })
  }
  if (added.length) market.hours = [...added.reverse(), ...market.hours]
  return market.hours.filter(row => row.hour >= since)
}

let market: Promise<DemoMarket> | null = null
let marketKey = ''

function loadMarket(seed: number, latestHour: number): Promise<DemoMarket> {
  const key = `${seed}|${latestHour}`
  if (!market || marketKey !== key) {
    marketKey = key
    market = createMarket(seed, latestHour).catch((err) => {
      if (marketKey === key) market = null
      throw err
    })
  }
  return market
}

/**
 * Static counterpart of /api/ggg-exchange/arbitrage: made-up exchange hours around the demo prices, evaluated
 * with the same code as the recorded ones.
 */
export async function demoArbitrage(query: URLSearchParams, seed: number, now = Date.now()): Promise<GggArbitrageResponse> {
  const league = query.get('league') ?? ''
  const base = (query.get('base') ?? 'exalted') as GggArbitrageCurrency
  const windowHours = Number(query.get('window') ?? 6) as GggArbitrageWindow
  if (league !== demoFixtureIndex.league.id) throw new DemoApiError(404, 'Unknown league')
  if (!GGG_ARBITRAGE_CURRENCIES.includes(base)) throw new DemoApiError(400, 'Invalid base')
  if (!GGG_ARBITRAGE_WINDOWS.includes(windowHours)) throw new DemoApiError(400, 'Invalid window')
  const latestHour = demoHistoryWindow(now).to - GGG_HOUR_MS
  const demoMarket = await loadMarket(seed, latestHour)
  const hours = hoursSince(demoMarket, gggArbitrageSince(latestHour, windowHours), latestHour)
  const result = buildGggArbitrage(hours, REFS, base, windowHours, latestHour)
  if (!result) throw new DemoApiError(404, 'No demo exchange data')
  return {
    league,
    status: 'ok',
    ...result,
    rows: result.rows.map(({ self, ...entry }) => {
      const { type, line } = demoMarket.items[self - GGG_ARBITRAGE_CURRENCIES.length]!
      return { metadataId: `${type}:${line.id}`, name: line.name ?? line.id, id: line.id, type, ...(line.image ? { image: line.image } : {}), ...entry }
    })
  }
}
