import { and, asc, count, eq, gte, isNotNull, min } from 'drizzle-orm'
import type { ExchangeType, GggGapFillState } from '~~/shared/types/poe'
import { SNAPSHOT_DAY_MS, isUniqueItemType, snapshotBucket, snapshotBucketMs } from '~~/shared/types/constants'
import { GGG_REFERENCE_ITEM_IDS } from '~~/shared/utils/gggItems'
import { GGG_HOUR_MS } from '~~/shared/utils/gggItemSeries'
import { GGG_PRICE_WINDOW_HOURS, calculateGggPrices, calculateRecentGggPrices, type GggReferenceIndexes } from '~~/shared/utils/gggPrices'
import { TYPICAL_CURRENCY_IDS } from '~~/shared/utils/typicalCurrencies'
import { useDb, type DatabaseTables } from '~~/server/utils/db'
import { resolveGggExchangeEnabled } from '~~/server/utils/gggExchange'
import { readGggHourRows } from '~~/server/utils/gggExchangeDays'
import { ensureGggItemIndexes } from '~~/server/utils/gggExchangeStore'
import { readGggCatalogMatches } from '~~/server/utils/gggItemLookup'
import { resolveGggPricesSetting } from '~~/server/utils/gggOverview'
import { bumpHistoryVersion } from '~~/server/utils/historyCache'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'
import { resolveExchangeProviderName } from '~~/server/utils/providers'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveSnapshotTypes } from '~~/server/utils/snapshotConfig'
import { resolveSnapshotIntervalMinutes, resolveSnapshotRetentionDays } from '~~/server/utils/snapshotStore'
import { parseBoolean } from '~~/server/utils/parseBoolean'

/** Hours between the start of the newest hour in the price window and the snapshot it stands for: own prices include the hour before the snapshot, poe.ninja publishes it later. */
const OWN_DELAY_HOURS = 1
const PROVIDER_DELAY_HOURS = 2
const CHUNK_TARGETS = 12
const MAX_REMEMBERED_EMPTY = 50_000

type SnapshotInsert = DatabaseTables['snapshots']['$inferInsert']
type CategoryItems = Array<{ id: string, idx: number }>

/** Category buckets without a single priced item, so they are not evaluated again every hour. */
const emptyBuckets = new Set<string>()

export function resetSnapshotGapFillForTests(): void {
  emptyBuckets.clear()
}

function gapFillEnabled(): boolean {
  return parseBoolean(useRuntimeConfig().gggExchange?.fillSnapshots, true)
}

/** `provider` = the prices of the configured provider were not verified against GGG data, so nothing is filled. */
export function resolveGapFillState(): GggGapFillState {
  if (!gapFillEnabled() || !resolveGggExchangeEnabled()) return 'off'
  return resolveExchangeProviderName(useRuntimeConfig().exchangeProvider) === 'poe.ninja' ? 'active' : 'provider'
}

export async function countCalculatedSnapshots(): Promise<number> {
  const { db, tables: { snapshots } } = await useDb()
  const [row] = await db.select({ count: count() }).from(snapshots).where(isNotNull(snapshots.source))
  return Number(row?.count ?? 0)
}

async function removeCalculatedSnapshots(): Promise<number> {
  const { db, tables: { snapshots } } = await useDb()
  const pairs = await db
    .select({ league: snapshots.league, type: snapshots.type, count: count() })
    .from(snapshots)
    .where(isNotNull(snapshots.source))
    .groupBy(snapshots.league, snapshots.type)
  if (!pairs.length) return 0
  await db.delete(snapshots).where(isNotNull(snapshots.source))
  for (const pair of pairs) bumpHistoryVersion(pair.league, pair.type)
  return pairs.reduce((total, pair) => total + Number(pair.count), 0)
}

async function readFirstHour(league: string): Promise<number | null> {
  const { db, tables: { gggExchangeHours } } = await useDb()
  const [row] = await db.select({ first: min(gggExchangeHours.hour) }).from(gggExchangeHours).where(eq(gggExchangeHours.league, league))
  return row?.first == null ? null : Number(row.first)
}

async function readFilledBuckets(league: string, type: ExchangeType, from: number, stepMs: number): Promise<Set<number>> {
  const { db, tables: { snapshots } } = await useDb()
  const rows = await db
    .select({ t: snapshots.t })
    .from(snapshots)
    .where(and(eq(snapshots.league, league), eq(snapshots.type, type), gte(snapshots.t, from)))
    .orderBy(asc(snapshots.t))
  return new Set(rows.map(row => snapshotBucket(Number(row.t), stepMs)))
}

async function readCategoryItems(league: string, types: ExchangeType[], indexes: Map<string, number>, now: number): Promise<Map<ExchangeType, CategoryItems>> {
  const out = new Map<ExchangeType, CategoryItems>()
  for (const match of await readGggCatalogMatches(league, now)) {
    const idx = indexes.get(match.metadataId)
    if (idx === undefined || !types.includes(match.type)) continue
    const items = out.get(match.type)
    if (items) items.push({ id: match.id, idx })
    else out.set(match.type, [{ id: match.id, idx }])
  }
  return out
}

function hourOf(t: number): number {
  return Math.floor(t / GGG_HOUR_MS) * GGG_HOUR_MS
}

/** Missing buckets in runs that are close enough to share their exchange hours. */
function chunkTargets(targets: number[]): number[][] {
  const chunks: number[][] = []
  for (const t of targets) {
    const chunk = chunks.at(-1)
    if (chunk && chunk.length < CHUNK_TARGETS && t - chunk[0]! <= CHUNK_TARGETS * GGG_HOUR_MS) chunk.push(t)
    else chunks.push([t])
  }
  return chunks
}

async function fillLeague(league: string, types: ExchangeType[], indexes: Map<string, number>, references: GggReferenceIndexes, now: number): Promise<number> {
  const firstHour = await readFirstHour(league)
  const categories = await readCategoryItems(league, types, indexes, now)
  if (firstHour === null || !categories.size) return 0

  // GGG publishes hours, so a shorter snapshot interval is filled with one snapshot per hour.
  const stepMs = Math.max(snapshotBucketMs(resolveSnapshotIntervalMinutes()), GGG_HOUR_MS)
  // Calculated like the snapshots around them: the way of the current prices, or the one of poe.ninja.
  const ownPrices = resolveGggPricesSetting() === 'active'
  const calculate = ownPrices ? calculateRecentGggPrices : calculateGggPrices
  const delayHours = ownPrices ? OWN_DELAY_HOURS : PROVIDER_DELAY_HOURS
  const startHours = delayHours + GGG_PRICE_WINDOW_HOURS - 1
  const from = Math.max(firstHour + startHours * GGG_HOUR_MS, now - resolveSnapshotRetentionDays() * SNAPSHOT_DAY_MS)
  const missing = new Map<number, ExchangeType[]>()
  for (const type of categories.keys()) {
    const filled = await readFilledBuckets(league, type, from - stepMs, stepMs)
    // Provider snapshots are only written into the running bucket, so completed ones can no longer get one.
    for (let t = snapshotBucket(from + stepMs - 1, stepMs); t + stepMs <= now; t += stepMs) {
      if (filled.has(t) || emptyBuckets.has(JSON.stringify([league, type, t]))) continue
      const entry = missing.get(t)
      if (entry) entry.push(type)
      else missing.set(t, [type])
    }
  }
  if (!missing.size) return 0

  const { db, tables: { snapshots } } = await useDb()
  let stored = 0
  for (const targets of chunkTargets([...missing.keys()].sort((a, b) => a - b))) {
    const rows = await readGggHourRows(league, hourOf(targets[0]!) - startHours * GGG_HOUR_MS, hourOf(targets.at(-1)!) - (delayHours - 1) * GGG_HOUR_MS)
    const pairsByHour = new Map(rows.map(row => [row.hour, row.pairs]))
    const changed = new Set<ExchangeType>()
    for (const t of targets) {
      const window: number[][][] = []
      for (let offset = startHours; offset >= delayHours; offset--) {
        const pairs = pairsByHour.get(hourOf(t) - offset * GGG_HOUR_MS)
        if (pairs) window.push(pairs)
      }
      if (window.length < GGG_PRICE_WINDOW_HOURS) continue
      const prices = calculate(window, references)
      const values: SnapshotInsert[] = []
      for (const type of missing.get(t)!) {
        const rates: Record<string, number> = {}
        const volumes: Record<string, number> = {}
        for (const { id, idx } of categories.get(type)!) {
          const price = prices.get(idx)
          if (!price) continue
          rates[id] = price.price
          volumes[id] = price.volume
        }
        if (!Object.keys(rates).length) {
          if (emptyBuckets.size >= MAX_REMEMBERED_EMPTY) emptyBuckets.clear()
          emptyBuckets.add(JSON.stringify([league, type, t]))
          continue
        }
        for (const id of TYPICAL_CURRENCY_IDS) {
          const price = prices.get(references[id])
          if (price && rates[id] === undefined) rates[id] = price.price
        }
        values.push({ league, type, t, rates, volumes, source: 'ggg' })
        changed.add(type)
      }
      if (values.length) {
        await db.insert(snapshots).values(values).onConflictDoNothing()
        stored += values.length
      }
      // node:sqlite and the calculation are synchronous: let requests through between two buckets.
      await new Promise(resolve => setImmediate(resolve))
    }
    for (const type of changed) bumpHistoryVersion(league, type)
  }
  return stored
}

/**
 * Stores calculated snapshots (`source: 'ggg'`) for every completed bucket of the recorded leagues and
 * categories without any snapshot, back to the first recorded GGG exchange hour. Existing snapshots are
 * never changed and no snapshot listeners run, so old hours cannot trigger alerts. Switching the option
 * off removes the calculated snapshots again; they can be rebuilt from the stored exchange hours.
 */
export async function fillSnapshotGaps(now = Date.now()): Promise<number> {
  if (!gapFillEnabled()) {
    const removed = await removeCalculatedSnapshots()
    if (removed) serverLog.info(`[ggg-exchange] removed ${removed} calculated snapshot(s) (POE2_GGG_EXCHANGE_FILL_SNAPSHOTS=false)`)
    return 0
  }
  if (resolveGapFillState() !== 'active') return 0
  const leagues = await resolveRecordedLeagues()
  const types = resolveSnapshotTypes().filter(type => !isUniqueItemType(type))
  if (!leagues?.length || !types.length) return 0

  const indexes = await ensureGggItemIndexes([])
  const divine = indexes.get(GGG_REFERENCE_ITEM_IDS.divine)
  const exalted = indexes.get(GGG_REFERENCE_ITEM_IDS.exalted)
  const chaos = indexes.get(GGG_REFERENCE_ITEM_IDS.chaos)
  if (divine === undefined || exalted === undefined || chaos === undefined) return 0

  let stored = 0
  for (const league of leagues) stored += await fillLeague(league, types, indexes, { divine, exalted, chaos }, now)
  if (stored) serverLog.info(`[ggg-exchange] filled ${stored} missing snapshot(s) from GGG exchange hours`)
  return stored
}
