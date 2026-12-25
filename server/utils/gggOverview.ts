import type { ExchangeLine, ExchangeOverviewResponse, ExchangeType, GggPricesState, Sparkline } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE, isUniqueItemType } from '~~/shared/types/constants'
import { GGG_REFERENCE_ITEM_IDS } from '~~/shared/utils/gggItems'
import { GGG_DAY_MS, GGG_HOUR_MS } from '~~/shared/utils/gggItemSeries'
import { GGG_PRICE_WINDOW_HOURS, calculateGggTradeRates, calculateRecentGggPrices, type GggPrice, type GggReferenceIndexes, type GggTradeRates } from '~~/shared/utils/gggPrices'
import type { DirectRates, PriceOrigin } from '~~/shared/utils/priceOrigin'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { invalidateExchangeCache } from '~~/server/utils/exchangeCache'
import { resolveGggExchangeEnabled } from '~~/server/utils/gggExchange'
import { readGggHourRows } from '~~/server/utils/gggExchangeDays'
import { readGggItemIndexes, readGggLeagueCursor } from '~~/server/utils/gggExchangeStore'
import { gggMetadataIdForCatalogEntry, readGggCatalogMatches } from '~~/server/utils/gggItemLookup'
import { readItemCatalog } from '~~/server/utils/itemCatalog'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'
import { resolveExchangeProviderName } from '~~/server/utils/providers'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveSnapshotTypes } from '~~/server/utils/snapshotConfig'
import { recordItemCatalog, recordSnapshotFromOverview, resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'
import { parseBoolean } from '~~/server/utils/tradeConfig'

/** Older exchange hours (start of the hour vs. now) are not used, the provider answers instead. */
export const GGG_PRICE_MAX_AGE_MS = 4 * GGG_HOUR_MS
/** Names, icons and new items come from the provider at least this often. */
export const GGG_METADATA_MAX_AGE_MS = GGG_DAY_MS
const TREND_DAYS = 7
/** Slightly below an hour, so the hourly run does not skip every other refresh. */
const EXTRA_LINES_REFRESH_MS = 55 * 60_000
const EXTRA_LINES_MIN_AGE_MS = 3 * GGG_HOUR_MS
const MAX_CACHED_LEAGUES = 20

interface LeaguePrices {
  latestHour: number
  prices: Map<number, GggPrice>
  /** Main pair of every item and what it costs in the other main currencies. */
  trades: Map<number, GggTradeRates>
  references: GggReferenceIndexes
  /** Prices 7, 6, ... 1 days before the newest hour, for the daily trend. */
  earlier: Array<Map<number, GggPrice>>
  indexes: Map<string, number>
}

interface ExtraLines {
  at: number
  lines: ExchangeLine[]
}

const priceCache = new Map<string, LeaguePrices>()
/** Provider lines without an exchange item (e.g. new in a patch and missing in gggItems.json). */
const extraLines = new Map<string, ExtraLines>()
const pendingMetadata = new Set<string>()
const seenUncataloged = new Map<string, Set<string>>()

export function resetGggOverviewForTests(): void {
  priceCache.clear()
  extraLines.clear()
  pendingMetadata.clear()
  seenUncataloged.clear()
}

function pairKey(league: string, type: ExchangeType): string {
  return JSON.stringify([league, type])
}

/** Configured state; `provider` = the calculation was only compared with poe.ninja, other providers keep their prices. */
export function resolveGggPricesSetting(): Exclude<GggPricesState, 'waiting'> {
  if (!parseBoolean(useRuntimeConfig().gggExchange?.prices, true) || !resolveGggExchangeEnabled()) return 'off'
  return resolveExchangeProviderName(useRuntimeConfig().exchangeProvider) === 'poe.ninja' ? 'active' : 'provider'
}

function isExchangeCategory(type: ExchangeType): boolean {
  return type !== TRACKED_ITEMS_TYPE && !isUniqueItemType(type)
}

function readReferences(indexes: ReadonlyMap<string, number>): GggReferenceIndexes | null {
  const divine = indexes.get(GGG_REFERENCE_ITEM_IDS.divine)
  const exalted = indexes.get(GGG_REFERENCE_ITEM_IDS.exalted)
  const chaos = indexes.get(GGG_REFERENCE_ITEM_IDS.chaos)
  return divine === undefined || exalted === undefined || chaos === undefined ? null : { divine, exalted, chaos }
}

async function readWindow(league: string, latestHour: number): Promise<number[][][]> {
  const rows = await readGggHourRows(league, latestHour - (GGG_PRICE_WINDOW_HOURS - 1) * GGG_HOUR_MS, latestHour + GGG_HOUR_MS)
  return rows.map(row => row.pairs)
}

/** Prices of the newest stored hours of a league, null while they are missing, incomplete or too old. */
async function readLeaguePrices(league: string, now: number): Promise<LeaguePrices | null> {
  const latestHour = await readGggLeagueCursor(league)
  if (latestHour === null || now - latestHour > GGG_PRICE_MAX_AGE_MS) return null
  const cached = priceCache.get(league)
  if (cached?.latestHour === latestHour) return cached

  const indexes = await readGggItemIndexes()
  const references = readReferences(indexes)
  if (!references) return null
  const window = await readWindow(league, latestHour)
  if (window.length < GGG_PRICE_WINDOW_HOURS) return null
  const prices = calculateRecentGggPrices(window, references)
  if (!Object.values(references).every(idx => prices.has(idx))) return null

  const earlier: LeaguePrices['earlier'] = []
  for (let days = TREND_DAYS; days >= 1; days--) {
    // node:sqlite and the calculation are synchronous: let requests through between two windows.
    await new Promise(resolve => setImmediate(resolve))
    const past = await readWindow(league, latestHour - days * GGG_DAY_MS)
    earlier.push(past.length ? calculateRecentGggPrices(past, references) : new Map())
  }
  const entry = { latestHour, prices, trades: calculateGggTradeRates(window, references, prices), references, earlier, indexes }
  priceCache.delete(league)
  priceCache.set(league, entry)
  while (priceCache.size > MAX_CACHED_LEAGUES) priceCache.delete(priceCache.keys().next().value as string)
  return entry
}

/** Daily trend against the Divine Orb, relative to the oldest known price of the week. */
function buildTrend(idx: number, { prices, earlier }: LeaguePrices): Sparkline {
  const values = [...earlier, prices].map(day => day.get(idx)?.price ?? null)
  const base = values.find(value => value !== null) ?? null
  const data = values.map(value => value === null || base === null ? null : (value / base - 1) * 100)
  return { totalChange: data.at(-1) ?? 0, data }
}

function priceOriginOf(idx: number, { trades, references }: LeaguePrices): PriceOrigin {
  const trade = trades.get(idx)
  if (!trade) return {}
  const directRates: DirectRates = {}
  for (const id of TYPICAL_CURRENCY_IDS) {
    const rate = trade.others.get(references[id])
    if (rate !== undefined) directRates[id] = rate
  }
  return { tradeCurrency: TYPICAL_CURRENCY_IDS.find(id => references[id] === trade.partner), directRates }
}

async function isRecordedExchangePair(league: string, type: ExchangeType): Promise<boolean> {
  if (!isExchangeCategory(type) || !resolveSnapshotTypes().includes(type)) return false
  return (await resolveRecordedLeagues())?.includes(league) ?? false
}

/** Categories of a league whose current prices come from the exchange hours. */
export async function readGggPricedTypes(league: string, now = Date.now()): Promise<ExchangeType[]> {
  if (resolveGggPricesSetting() !== 'active') return []
  if (!(await resolveRecordedLeagues())?.includes(league)) return []
  if (!await readLeaguePrices(league, now)) return []
  return resolveSnapshotTypes().filter(isExchangeCategory)
}

export type GggOverview = ExchangeOverviewResponse & { pricesUntil: number }

/**
 * Exchange overview of a recorded category in the shape of the provider response, with prices and volumes
 * calculated from the newest stored exchange hours. Null when the provider has to answer: prices switched off,
 * pair not recorded, exchange hours missing or too old, or no item names known yet.
 */
export async function loadGggOverview(league: string, type: ExchangeType, now = Date.now()): Promise<GggOverview | null> {
  if (resolveGggPricesSetting() !== 'active' || !await isRecordedExchangePair(league, type)) return null
  const leaguePrices = await readLeaguePrices(league, now)
  if (!leaguePrices) return null
  const { prices, indexes, latestHour } = leaguePrices

  const lines: ExchangeLine[] = []
  for (const entry of (await readItemCatalog(league, type)).values()) {
    const metadataId = gggMetadataIdForCatalogEntry(type, entry)
    const idx = metadataId ? indexes.get(metadataId) : undefined
    const price = idx === undefined ? undefined : prices.get(idx)
    if (idx === undefined || !price) continue
    lines.push({
      id: entry.id,
      name: entry.name,
      image: entry.image,
      category: entry.category,
      primaryValue: price.price,
      volumePrimaryValue: price.volume,
      sparkline: buildTrend(idx, leaguePrices),
      ...priceOriginOf(idx, leaguePrices)
    })
  }
  if (!lines.length) return null

  const extra = extraLines.get(pairKey(league, type))
  if (extra && now - extra.at <= Math.max(EXTRA_LINES_MIN_AGE_MS, 2 * resolveSnapshotIntervalMinutes() * 60_000)) lines.push(...extra.lines)
  lines.sort((a, b) => (b.volumePrimaryValue ?? 0) - (a.volumePrimaryValue ?? 0))

  const priceOf = (id: 'exalted' | 'chaos') => prices.get(indexes.get(GGG_REFERENCE_ITEM_IDS[id])!)!.price
  return {
    core: {
      items: TYPICAL_CURRENCY_IDS.map(id => ({ id, ...TYPICAL_CURRENCY_META[id], category: 'Currency' })),
      rates: { exalted: 1 / priceOf('exalted'), chaos: 1 / priceOf('chaos') },
      primary: 'divine',
      secondary: 'chaos'
    },
    lines,
    items: lines.map(line => ({ id: line.id, name: line.name ?? line.id, image: line.image, category: line.category })),
    sparklineWindowHours: TREND_DAYS * 24,
    pricesUntil: latestHour + GGG_HOUR_MS
  }
}

/** Currency behind the price of every catalog item of a GGG priced category; empty for all other categories. */
export async function readGggPriceOrigins(league: string, type: ExchangeType, catalog: Awaited<ReturnType<typeof readItemCatalog>>, now = Date.now()): Promise<Map<string, PriceOrigin>> {
  const out = new Map<string, PriceOrigin>()
  if (!isExchangeCategory(type) || resolveGggPricesSetting() !== 'active') return out
  const leaguePrices = await readLeaguePrices(league, now)
  if (!leaguePrices) return out
  for (const entry of catalog.values()) {
    const metadataId = gggMetadataIdForCatalogEntry(type, entry)
    const idx = metadataId ? leaguePrices.indexes.get(metadataId) : undefined
    if (idx !== undefined) out.set(entry.id, priceOriginOf(idx, leaguePrices))
  }
  return out
}

/** Marks every category for a refresh when items were traded that no category of the league lists yet. */
async function noteUncatalogedItems(league: string, types: ExchangeType[], { prices, indexes }: LeaguePrices, now: number): Promise<void> {
  const known = new Set((await readGggCatalogMatches(league, now)).map(match => match.metadataId))
  const seen = seenUncataloged.get(league) ?? new Set<string>()
  seenUncataloged.set(league, seen)
  let added = false
  for (const [metadataId, idx] of indexes) {
    if (!prices.has(idx) || known.has(metadataId) || seen.has(metadataId)) continue
    seen.add(metadataId)
    added = true
  }
  if (added) for (const type of types) pendingMetadata.add(pairKey(league, type))
}

/**
 * Categories the scheduler still has to request from the provider although their prices come from GGG: names and
 * icons once a day, at once when unknown items were traded (new league or patch), and every hour while the provider
 * lists items without an exchange counterpart, whose prices only the provider has.
 */
export async function findGggMetadataDue(league: string, now = Date.now()): Promise<Set<ExchangeType>> {
  const due = new Set<ExchangeType>()
  const types = await readGggPricedTypes(league, now)
  const prices = types.length ? await readLeaguePrices(league, now) : null
  if (!prices) return due
  await noteUncatalogedItems(league, types, prices, now)
  for (const type of types) {
    const entries = [...(await readItemCatalog(league, type)).values()]
    const refreshedAt = entries.reduce((latest, entry) => Math.max(latest, entry.updatedAt), 0)
    const current = entries.filter(entry => entry.updatedAt === refreshedAt)
    const extraAt = extraLines.get(pairKey(league, type))?.at ?? 0
    if (pendingMetadata.has(pairKey(league, type))
      || now - refreshedAt >= GGG_METADATA_MAX_AGE_MS
      || (now - extraAt >= EXTRA_LINES_REFRESH_MS && current.some(entry => !gggMetadataIdForCatalogEntry(type, entry)))) due.add(type)
  }
  return due
}

/** Takes names, icons and the lines without exchange item from a provider response. */
export async function rememberProviderMetadata(league: string, type: ExchangeType, data: ExchangeOverviewResponse, now = Date.now()): Promise<void> {
  if (!data.lines.length) return
  const itemsById = new Map(data.items.map(item => [item.id, item]))
  const lines = data.core.primary === 'divine'
    ? data.lines
        .map((line) => {
          const item = itemsById.get(line.id)
          return { ...line, name: line.name ?? item?.name ?? line.id, image: line.image ?? item?.image, category: line.category ?? item?.category }
        })
        .filter(line => line.primaryValue > 0 && !gggMetadataIdForCatalogEntry(type, line))
    : []
  extraLines.set(pairKey(league, type), { at: now, lines })
  pendingMetadata.delete(pairKey(league, type))
  await recordItemCatalog(league, type, data.lines, data.items)
}

/** Stores the snapshot of a GGG priced category; false when the provider has to deliver it. */
export async function recordGggSnapshot(league: string, type: ExchangeType): Promise<boolean> {
  const overview = await loadGggOverview(league, type)
  if (!overview) return false
  await recordSnapshotFromOverview(league, type, overview.lines, overview.core.primary, overview.core.rates, overview.items, { catalog: false })
  return true
}

/** After new exchange hours: updates the running snapshot of every GGG priced category and the cached live prices. */
export async function refreshGggPrices(leagues: string[]): Promise<void> {
  for (const league of leagues) {
    for (const type of await readGggPricedTypes(league)) {
      try {
        if (await recordGggSnapshot(league, type)) await invalidateExchangeCache(league, type)
      } catch (err) {
        serverLog.warn(`[ggg-exchange] failed to update prices of ${league}/${type}`, err)
      }
    }
  }
}

/** State for the server info: `waiting` until at least one recorded league has current exchange hours. */
export async function readGggPricesStatus(now = Date.now()): Promise<{ state: GggPricesState, categories: number }> {
  const state = resolveGggPricesSetting()
  if (state !== 'active') return { state, categories: 0 }
  let categories = 0
  for (const league of await resolveRecordedLeagues() ?? []) categories += (await readGggPricedTypes(league, now)).length
  return { state: categories ? 'active' : 'waiting', categories }
}
