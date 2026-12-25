import type { ExchangeApiResponse, ExchangeLine, TrackedItemProfile, TrackedItemsResponse } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { demoHash, demoHistoryWindow, demoRandom } from '~~/shared/utils/demoHistory'
import { buildTradeSearchBody, type TradeQueryParams } from '~~/shared/utils/tradeQuery'
import { buildTradeLink } from '~/utils/tradeLink'
import { DemoApiError } from './errors'
import { demoFixtureIndex, loadDemoFixtureCategory } from './fixture'

/** Tracked item profiles of the demo build (stand-in for tracked-items.json). */
export const DEMO_TRACKED_PROFILES: TrackedItemProfile[] = [
  { id: 'heavy-belt-normal-ilvl82', label: 'Heavy Belt (Normal, ilvl 82+)', baseType: 'Heavy Belt', rarity: 'normal', minItemLevel: 82, minQuality: 0, corrupted: false, instantBuyout: true, onlineOnly: true, enabled: true },
  { id: 'sapphire-ring-normal-ilvl82', label: 'Sapphire Ring (Normal, ilvl 82+)', baseType: 'Sapphire Ring', rarity: 'normal', minItemLevel: 82, minQuality: 0, corrupted: false, instantBuyout: true, onlineOnly: true, enabled: true },
  { id: 'amethyst-ring-normal-ilvl82', label: 'Amethyst Ring (Normal, ilvl 82+)', baseType: 'Amethyst Ring', rarity: 'normal', minItemLevel: 82, minQuality: 0, corrupted: false, instantBuyout: true, onlineOnly: true, enabled: true },
  { id: 'stellar-amulet-normal-ilvl82', label: 'Stellar Amulet (Normal, ilvl 82+)', baseType: 'Stellar Amulet', rarity: 'normal', minItemLevel: 82, minQuality: 0, corrupted: false, instantBuyout: true, onlineOnly: true, enabled: true }
]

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
      tradeUrl: await buildTradeLink(demoFixtureIndex.sourceLeague, buildTradeSearchBody(profile).query)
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
