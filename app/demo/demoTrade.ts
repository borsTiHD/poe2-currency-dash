import type { ExchangeApiResponse, ExchangeLine, TrackedItemProfile, TrackedItemsResponse, TradeItemRarity, TradeSearchResponse } from '~~/shared/types/poe'
import { DEFAULT_TRADE_PRICE_METHOD, DEFAULT_TRADE_PRICE_SAMPLE_SIZE, TRACKED_ITEMS_TYPE, UNIQUE_ITEM_TYPES } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS, resolveTypicalCurrencyPrimaryValues } from '~~/shared/utils/typicalCurrencies'
import { demoHash, demoHistoryWindow, demoRandom } from '~~/shared/utils/demoHistory'
import { buildTradeSearchBody, type TradeQueryParams } from '~~/shared/utils/tradeQuery'
import { DemoApiError } from './errors'
import { demoFixtureIndex, loadDemoFixtureCategory } from './fixture'

/** Tracked item profiles of the demo build (stand-in for tracked-items.json). */
export const DEMO_TRACKED_PROFILES: TrackedItemProfile[] = [
  { id: 'heavy-belt-normal-ilvl82', label: 'Heavy Belt (Normal, ilvl 82+)', baseType: 'Heavy Belt', rarity: 'normal', minItemLevel: 82, minQuality: 0, corrupted: false, instantBuyout: true, onlineOnly: true, enabled: true },
  { id: 'sapphire-ring-normal-ilvl82', label: 'Sapphire Ring (Normal, ilvl 82+)', baseType: 'Sapphire Ring', rarity: 'normal', minItemLevel: 82, minQuality: 0, corrupted: false, instantBuyout: true, onlineOnly: true, enabled: true },
  { id: 'amethyst-ring-normal-ilvl82', label: 'Amethyst Ring (Normal, ilvl 82+)', baseType: 'Amethyst Ring', rarity: 'normal', minItemLevel: 82, minQuality: 0, corrupted: false, instantBuyout: true, onlineOnly: true, enabled: true },
  { id: 'stellar-amulet-normal-ilvl82', label: 'Stellar Amulet (Normal, ilvl 82+)', baseType: 'Stellar Amulet', rarity: 'normal', minItemLevel: 82, minQuality: 0, corrupted: false, instantBuyout: true, onlineOnly: true, enabled: true }
]

const RARITIES: TradeItemRarity[] = ['normal', 'magic', 'rare', 'unique', 'any']

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Same official trade URL as the server (`buildTradeSearchUrl`), gzipped with the browser CompressionStream. */
export async function buildDemoTradeUrl(league: string, params: TradeQueryParams): Promise<string> {
  const base = `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}`
  if (typeof CompressionStream === 'undefined') return base
  const json = JSON.stringify(buildTradeSearchBody(params).query)
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  return `${base}/${bytesToBase64Url(bytes)}`
}

async function demoCurrencyCore() {
  const currency = await loadDemoFixtureCategory('Currency')
  if (!currency) throw new DemoApiError(500, 'Demo currency data missing')
  return currency.core
}

/** Pseudo price in primary currency units, stable per profile/query. */
function pseudoPrice(key: string, params: TradeQueryParams): { price: number, totalMatches: number } {
  const rng = demoRandom(demoHash(key))
  const rarity = params.rarity ?? 'normal'
  const [low, high] = rarity === 'unique' ? [-1.5, 1] : rarity === 'rare' ? [-1.8, 0.3] : [-2.6, -0.8]
  let price = 10 ** (low + rng() * (high - low))
  if (params.minItemLevel !== undefined) price *= 1 + Math.max(0, params.minItemLevel - 60) / 25
  if (params.minQuality) price *= 1 + params.minQuality / 40
  if (params.corrupted === true) price *= 0.6
  const totalMatches = Math.floor(rng() ** 2 * 1200)
  return { price: Number(price.toPrecision(4)), totalMatches }
}

export async function demoTrackedItems(): Promise<TrackedItemsResponse> {
  return { items: DEMO_TRACKED_PROFILES, refreshing: [], nextRunAt: null }
}

/** Static counterpart of /api/exchange?type=TrackedItems: one line per demo profile. */
export async function demoTrackedItemsExchange(league: string, now = Date.now()): Promise<ExchangeApiResponse> {
  const core = await demoCurrencyCore()
  const lines: ExchangeLine[] = await Promise.all(DEMO_TRACKED_PROFILES.map(async (profile) => {
    const { price, totalMatches } = pseudoPrice(profile.id, profile)
    return {
      id: profile.id,
      name: profile.label,
      baseType: profile.baseType,
      category: 'Tracked Item',
      primaryValue: price,
      listingCount: Math.max(5, totalMatches),
      tradeUrl: await buildDemoTradeUrl(demoFixtureIndex.sourceLeague, profile)
    }
  }))
  return {
    league,
    type: TRACKED_ITEMS_TYPE,
    fetchedAt: demoHistoryWindow(now).to,
    source: 'cache',
    provider: demoFixtureIndex.provider,
    core,
    lines,
    items: lines.map(line => ({ id: line.id, name: line.name ?? line.id, category: line.category }))
  }
}

async function findUniqueLine(name: string): Promise<ExchangeLine | null> {
  const needle = name.trim().toLowerCase()
  for (const type of UNIQUE_ITEM_TYPES) {
    const category = await loadDemoFixtureCategory(type)
    const line = category?.lines.find(l => l.name?.toLowerCase() === needle)
    if (line) return line
  }
  return null
}

function parseOptionalInt(value: string | null): number | undefined {
  if (!value?.trim()) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.min(100, Math.max(0, Math.floor(parsed))) : undefined
}

function parseOptionalBoolean(value: string | null): boolean | undefined {
  const normalized = value?.trim().toLowerCase()
  if (normalized && ['true', '1', 'yes', 'on'].includes(normalized)) return true
  if (normalized && ['false', '0', 'no', 'off'].includes(normalized)) return false
  return undefined
}

/**
 * Static counterpart of /api/trade/search: validates like the server and answers with
 * a deterministic pseudo quote (known uniques from the fixture keep their price/icon),
 * plus a real prefilled official trade URL for the fixture's source league.
 */
export async function demoTradeSearch(query: URLSearchParams, now = Date.now()): Promise<TradeSearchResponse> {
  const league = query.get('league')?.trim() ?? ''
  if (!league) throw new DemoApiError(400, 'Missing required query parameter: league')
  if (league !== demoFixtureIndex.league.id) throw new DemoApiError(404, 'Unknown league')
  const baseType = query.get('baseType')?.trim().slice(0, 120) || undefined
  const name = query.get('name')?.trim().slice(0, 120) || undefined
  if (!baseType && !name) throw new DemoApiError(400, 'Enter at least a base type or an item name.')
  const rarityRaw = (query.get('rarity') ?? 'normal').trim().toLowerCase()
  if (!RARITIES.includes(rarityRaw as TradeItemRarity)) {
    throw new DemoApiError(400, 'Invalid rarity. Use normal, magic, rare, unique, or any.')
  }
  const rarity = rarityRaw as TradeItemRarity
  const params: TradeQueryParams = {
    baseType,
    name,
    rarity,
    minItemLevel: parseOptionalInt(query.get('minItemLevel')),
    maxItemLevel: parseOptionalInt(query.get('maxItemLevel')),
    minQuality: parseOptionalInt(query.get('minQuality')),
    corrupted: parseOptionalBoolean(query.get('corrupted')),
    instantBuyout: true,
    onlineOnly: true
  }
  const tradeUrl = await buildDemoTradeUrl(demoFixtureIndex.sourceLeague, params)
  const response: Omit<TradeSearchResponse, 'quote'> = {
    league,
    query: { baseType, name, rarity, minItemLevel: params.minItemLevel, minQuality: params.minQuality },
    tradeUrl
  }

  const key = JSON.stringify(params).toLowerCase()
  const unique = name ? await findUniqueLine(name) : null
  const pseudo = pseudoPrice(key, params)
  if (!unique && pseudo.totalMatches < 15) {
    return { ...response, quote: null, message: 'No matching listings found.' }
  }

  const core = await demoCurrencyCore()
  const rng = demoRandom(demoHash(`${key}:spread`))
  const estimate = unique ? unique.primaryValue : pseudo.price
  const typical = resolveTypicalCurrencyPrimaryValues(core)
  const prices: Record<string, number> = {}
  for (const id of TYPICAL_CURRENCY_IDS) {
    const value = typical[id]
    if (value) prices[id] = Number((estimate / value).toPrecision(4))
  }
  const totalMatches = unique?.listingCount ?? pseudo.totalMatches
  const sampleCount = Math.min(DEFAULT_TRADE_PRICE_SAMPLE_SIZE, totalMatches)
  return {
    ...response,
    quote: {
      primary: core.primary,
      estimate,
      method: DEFAULT_TRADE_PRICE_METHOD,
      median: Number((estimate * (1 + rng() * 0.08)).toPrecision(4)),
      min: Number((estimate * (0.6 + rng() * 0.3)).toPrecision(4)),
      prices,
      listingCount: sampleCount,
      sampleCount,
      totalMatches,
      fetchedAt: now,
      tradeUrl,
      icon: unique?.image,
      cached: false
    }
  }
}
