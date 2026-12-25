import type { ExchangeType, MarketApiItem, MarketApiResponse, MarketCategoryInfo, MarketReference, SnapshotRecord } from '~~/shared/types/poe'
import type { PriceOrigin } from '~~/shared/utils/priceOrigin'
import { EXCHANGE_TYPES, TRACKED_ITEMS_TYPE, rangeModeToMs, type ChangeRangeMode } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_ID_SET } from '~~/shared/utils/typicalCurrencies'
import { readLatestSnapshot, resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'
import { readRangeStartSnapshot, snapshotCadenceMinutes } from '~~/server/utils/rangeStart'
import { readUnsettledIds } from '~~/server/utils/settledRates'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'
import { resolveRecordedTypes } from '~~/server/utils/recording'
import { readItemCatalog, upsertItemCatalog } from '~~/server/utils/itemCatalog'
import { readCachedExchange } from '~~/server/utils/exchangeCache'
import { readGggPriceOrigins } from '~~/server/utils/gggOverview'
import { serverLog } from '~~/server/utils/serverLog'

const MINUTE_MS = 60 * 1000

/** A tracked category counts as stale once its latest snapshot is older than this many scheduler intervals. */
export const MARKET_STALE_INTERVALS = 3

function isPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function typicalValues(rates: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const id of TYPICAL_CURRENCY_IDS) {
    const value = rates[id]
    if (isPositive(value)) out[id] = value
  }
  return out
}

async function trackedTypes(league: string): Promise<Set<ExchangeType>> {
  const leagues = await resolveRecordedLeagues()
  if (!leagues?.includes(league)) return new Set()
  return new Set<ExchangeType>(resolveRecordedTypes())
}

/**
 * The catalog fills with the next snapshot; until then (e.g. right after an upgrade)
 * labels come from a cached `/api/exchange` response if there is one.
 */
async function backfillCatalogFromCache(league: string, type: ExchangeType, catalog: Awaited<ReturnType<typeof readItemCatalog>>) {
  const cached = await readCachedExchange(league, type)
  if (!cached) return catalog
  try {
    await upsertItemCatalog(league, type, cached.lines, cached.items)
    return await readItemCatalog(league, type)
  } catch (err) {
    serverLog.warn('[market] failed to backfill item catalog from cache', err)
    return catalog
  }
}

async function buildCategoryItems(
  league: string,
  type: ExchangeType,
  latest: SnapshotRecord,
  first: SnapshotRecord | undefined
): Promise<MarketApiItem[]> {
  let catalog = await readItemCatalog(league, type)
  if (!catalog.size && type !== TRACKED_ITEMS_TYPE) catalog = await backfillCatalogFromCache(league, type, catalog)
  const unsettled = first
    ? new Set([...await readUnsettledIds(league, type, first), ...await readUnsettledIds(league, type, latest)])
    : new Set<string>()
  const origins = await readGggPriceOrigins(league, type, catalog).catch((err) => {
    serverLog.warn('[market] failed to read the trade currencies', err)
    return new Map<string, PriceOrigin>()
  })
  const items: MarketApiItem[] = []
  for (const [id, value] of Object.entries(latest.rates)) {
    if (!isPositive(value)) continue
    const meta = catalog.get(id)
    if (type !== 'Currency' && TYPICAL_CURRENCY_ID_SET.has(id) && !meta) continue
    const startValue = first?.rates[id]
    const rawVolume = latest.volumes?.[id]
    const item: MarketApiItem = {
      type,
      id,
      name: meta?.name ?? id,
      value,
      ...(meta?.image ? { image: meta.image } : {}),
      ...(meta?.category ? { category: meta.category } : {}),
      ...(meta?.baseType ? { baseType: meta.baseType } : {}),
      ...(isPositive(startValue) ? { startValue } : {}),
      ...(isPositive(startValue) && unsettled.has(id) ? { unsettled: true as const } : {}),
      ...origins.get(id)
    }
    if (type === TRACKED_ITEMS_TYPE) {
      const listings = isPositive(rawVolume) ? rawVolume : meta?.listingCount
      if (listings !== undefined) item.listingCount = listings
    } else {
      if (isPositive(rawVolume)) item.volume = rawVolume
      if (meta?.listingCount !== undefined) item.listingCount = meta.listingCount
    }
    items.push(item)
  }
  return items
}

/**
 * Whole-market view of a league from stored snapshots only (no upstream request):
 * latest snapshot + first snapshot inside the range per category, labelled via the
 * item catalog. Only categories the server tracks (POE2_SNAPSHOT_TYPES, TrackedItems
 * when trade is enabled) with a fresh snapshot contribute items; the rest is reported
 * in `categories` so the UI can explain what is missing.
 */
export async function buildMarketOverview(league: string, range: ChangeRangeMode, now = Date.now()): Promise<MarketApiResponse> {
  const snapshotIntervalMinutes = resolveSnapshotIntervalMinutes()
  const tracked = await trackedTypes(league)
  const rangeMs = rangeModeToMs(range)
  const since = rangeMs === null ? undefined : now - rangeMs

  const categories: MarketCategoryInfo[] = []
  const references: Partial<Record<ExchangeType, MarketReference>> = {}
  const items: MarketApiItem[] = []

  for (const type of EXCHANGE_TYPES) {
    const isTracked = tracked.has(type)
    if (!isTracked) {
      categories.push({ type, tracked: false, status: 'untracked', latestAt: null, startAt: null, itemCount: 0 })
      continue
    }
    const latest = await readLatestSnapshot(league, type)
    if (!latest) {
      categories.push({ type, tracked: true, status: 'empty', latestAt: null, startAt: null, itemCount: 0 })
      continue
    }
    const staleAfterMs = MARKET_STALE_INTERVALS * snapshotCadenceMinutes(type, snapshotIntervalMinutes) * MINUTE_MS
    if (now - latest.t > staleAfterMs) {
      categories.push({ type, tracked: true, status: 'stale', latestAt: latest.t, startAt: null, itemCount: 0 })
      continue
    }
    const first = await readRangeStartSnapshot(league, type, since, latest, snapshotIntervalMinutes)
    const categoryItems = await buildCategoryItems(league, type, latest, first)
    references[type] = {
      start: first ? typicalValues(first.rates) : null,
      end: typicalValues(latest.rates)
    }
    items.push(...categoryItems)
    categories.push({
      type,
      tracked: true,
      status: 'ok',
      latestAt: latest.t,
      startAt: first?.t ?? null,
      itemCount: categoryItems.length
    })
  }

  return {
    league,
    range,
    generatedAt: now,
    intervalMinutes: snapshotIntervalMinutes,
    categories,
    references,
    items
  }
}
