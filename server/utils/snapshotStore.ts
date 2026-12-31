import { and, asc, count, desc, eq, gt, gte, lt, lte, max, min } from 'drizzle-orm'
import type { CurrencyPoint, ExchangeItem, ExchangeType, SnapshotRecord, SnapshotSource } from '~~/shared/types/poe'
import { DEFAULT_SNAPSHOT_INTERVAL_MINUTES, DEFAULT_SNAPSHOT_RETENTION_DAYS, SNAPSHOT_DAY_MS, formatSnapshotIntervalLabel, snapshotBucket, snapshotBucketMs } from '~~/shared/types/constants'
import { readJsonKeys, selectJsonColumn, selectJsonKeys, useDb, type DatabaseHandle } from '~~/server/utils/db'
import { resolveTypicalCurrencyPrimaryValues } from '~~/shared/utils/typicalCurrencies'
import { serverLog } from '~~/server/utils/serverLog'
import { upsertItemCatalog, type CatalogLine } from '~~/server/utils/itemCatalog'
import { bumpHistoryVersion } from '~~/server/utils/historyCache'
import { nextWorkTurn } from '~~/server/utils/workTurns'

type SnapshotRow = {
  league: string
  type: string
  t: number
  rates: Record<string, number>
  volumes?: unknown
  source?: SnapshotSource | null
}

export interface SnapshotMeta {
  count: number
  /** Snapshots calculated from GGG exchange hours, part of `count`. */
  calculated: number
  availableFrom?: number
  availableTo?: number
}

export function resolveSnapshotIntervalMinutes(): number {
  const raw = useRuntimeConfig().snapshot.intervalMinutes
  if (raw === undefined || raw === null || String(raw).trim() === '') return DEFAULT_SNAPSHOT_INTERVAL_MINUTES
  const parsed = Number(raw)
  if (Number.isFinite(parsed) && parsed >= 1) return Math.floor(parsed)
  serverLog.warn(`[snapshot] Invalid POE2_SNAPSHOT_INTERVAL_MINUTES "${String(raw)}", falling back to ${DEFAULT_SNAPSHOT_INTERVAL_MINUTES}.`)
  return DEFAULT_SNAPSHOT_INTERVAL_MINUTES
}

export function resolveSnapshotRetentionDays(): number {
  const raw = useRuntimeConfig().snapshot.retentionDays
  if (raw === undefined || raw === null || String(raw).trim() === '') return DEFAULT_SNAPSHOT_RETENTION_DAYS
  const parsed = Number(raw)
  if (Number.isFinite(parsed) && parsed >= 1) return Math.floor(parsed)
  serverLog.warn(`[snapshot] Invalid POE2_SNAPSHOT_RETENTION_DAYS "${String(raw)}", falling back to ${DEFAULT_SNAPSHOT_RETENTION_DAYS}.`)
  return DEFAULT_SNAPSHOT_RETENTION_DAYS
}

function toRecord(row: SnapshotRow): SnapshotRecord {
  const volumes = normalizeVolumes(row.volumes)
  return {
    t: Number(row.t),
    league: row.league,
    type: row.type as ExchangeType,
    rates: normalizeRates(row.rates),
    ...(volumes ? { volumes } : {}),
    ...(row.source ? { source: row.source } : {})
  }
}

function fullSnapshotColumns({ dialect, tables: { snapshots } }: DatabaseHandle) {
  return {
    league: snapshots.league,
    type: snapshots.type,
    t: snapshots.t,
    rates: selectJsonColumn(dialect, snapshots.rates),
    volumes: selectJsonColumn(dialect, snapshots.volumes),
    source: snapshots.source
  }
}

export async function readSnapshotMeta(league: string, type: ExchangeType): Promise<SnapshotMeta> {
  const { db, tables: { snapshots } } = await useDb()
  const [row] = await db
    .select({ count: count(), calculated: count(snapshots.source), from: min(snapshots.t), to: max(snapshots.t) })
    .from(snapshots)
    .where(and(eq(snapshots.league, league), eq(snapshots.type, type)))
  return {
    count: Number(row?.count ?? 0),
    calculated: Number(row?.calculated ?? 0),
    availableFrom: row?.from == null ? undefined : Number(row.from),
    availableTo: row?.to == null ? undefined : Number(row.to)
  }
}

export async function hasSnapshotsForLeague(league: string): Promise<boolean> {
  const { db, tables: { snapshots } } = await useDb()
  const [row] = await db
    .select({ t: snapshots.t })
    .from(snapshots)
    .where(eq(snapshots.league, league))
    .limit(1)
  return Boolean(row)
}

/** Leagues of the newest stored snapshots, several when they were stored for the same interval. */
export async function readNewestSnapshotLeagues(): Promise<string[]> {
  const { db, tables: { snapshots } } = await useDb()
  const rows = await db
    .select({ league: snapshots.league, t: max(snapshots.t) })
    .from(snapshots)
    .groupBy(snapshots.league)
  const newest = Math.max(...rows.map(row => Number(row.t)))
  return rows.filter(row => Number(row.t) === newest).map(row => row.league)
}

export async function readLatestSnapshot(
  league: string,
  type: ExchangeType
): Promise<SnapshotRecord | undefined> {
  const handle = await useDb()
  const { db, tables: { snapshots } } = handle
  const [row] = await db
    .select(fullSnapshotColumns(handle))
    .from(snapshots)
    .where(and(eq(snapshots.league, league), eq(snapshots.type, type)))
    .orderBy(desc(snapshots.t))
    .limit(1)
  return row ? toRecord(row as SnapshotRow) : undefined
}

export async function readFirstSnapshot(
  league: string,
  type: ExchangeType,
  since?: number
): Promise<SnapshotRecord | undefined> {
  const handle = await useDb()
  const { db, tables: { snapshots } } = handle
  const conditions = [eq(snapshots.league, league), eq(snapshots.type, type)]
  if (since !== undefined) conditions.push(gte(snapshots.t, since))
  const [row] = await db
    .select(fullSnapshotColumns(handle))
    .from(snapshots)
    .where(and(...conditions))
    .orderBy(asc(snapshots.t))
    .limit(1)
  return row ? toRecord(row as SnapshotRow) : undefined
}

/** Newest snapshot with `from <= t < before` (range start fallback for short ranges). */
export async function readSnapshotBefore(
  league: string,
  type: ExchangeType,
  before: number,
  from: number
): Promise<SnapshotRecord | undefined> {
  const handle = await useDb()
  const { db, tables: { snapshots } } = handle
  const [row] = await db
    .select(fullSnapshotColumns(handle))
    .from(snapshots)
    .where(and(eq(snapshots.league, league), eq(snapshots.type, type), lt(snapshots.t, before), gte(snapshots.t, from)))
    .orderBy(desc(snapshots.t))
    .limit(1)
  return row ? toRecord(row as SnapshotRow) : undefined
}

/** Rates of up to `limit` snapshots before and after `t` each, not further away than `windowMs`. */
export async function readRatesAround(
  league: string,
  type: ExchangeType,
  t: number,
  windowMs: number,
  limit: number
): Promise<Array<Record<string, number>>> {
  const { db, dialect, tables: { snapshots } } = await useDb()
  const columns = { rates: selectJsonColumn(dialect, snapshots.rates) }
  const pair = [eq(snapshots.league, league), eq(snapshots.type, type)]
  const before = await db
    .select(columns)
    .from(snapshots)
    .where(and(...pair, lt(snapshots.t, t), gte(snapshots.t, t - windowMs)))
    .orderBy(desc(snapshots.t))
    .limit(limit)
  const after = await db
    .select(columns)
    .from(snapshots)
    .where(and(...pair, gt(snapshots.t, t), lte(snapshots.t, t + windowMs)))
    .orderBy(asc(snapshots.t))
    .limit(limit)
  return [...before, ...after].map(row => normalizeRates(row.rates))
}

export interface ReadSnapshotsOptions {
  until?: number
  limit?: number
}

export async function readSnapshots(
  league: string,
  type: ExchangeType,
  since?: number,
  ids?: string[],
  options: ReadSnapshotsOptions = {}
): Promise<SnapshotRecord[]> {
  const handle = await useDb()
  const { db, dialect, tables: { snapshots } } = handle
  const conditions = [eq(snapshots.league, league), eq(snapshots.type, type)]
  if (since !== undefined) conditions.push(gte(snapshots.t, since))
  if (options.until !== undefined) conditions.push(lte(snapshots.t, options.until))
  const uniqueIds = ids ? Array.from(new Set(ids.filter(Boolean))) : []
  if (uniqueIds.length) {
    const query = db
      .select({
        t: snapshots.t,
        rates: selectJsonKeys(dialect, snapshots.rates, uniqueIds),
        volumes: selectJsonKeys(dialect, snapshots.volumes, uniqueIds),
        source: snapshots.source
      })
      .from(snapshots)
      .where(and(...conditions))
      .orderBy(asc(snapshots.t))
    const filtered = options.limit === undefined ? await query : await query.limit(options.limit)
    return filtered.map(row => toRecord({
      league,
      type,
      t: row.t,
      rates: pickPositiveNumbers(readJsonKeys(dialect, uniqueIds, row.rates)),
      volumes: pickPositiveNumbers(readJsonKeys(dialect, uniqueIds, row.volumes)),
      source: row.source
    }))
  }
  const query = db
    .select(fullSnapshotColumns(handle))
    .from(snapshots)
    .where(and(...conditions))
    .orderBy(asc(snapshots.t))
  const rows = options.limit === undefined ? await query : await query.limit(options.limit)
  return rows.map(row => toRecord(row as SnapshotRow))
}

/** Values (rows × ids) read in one go before other requests get their turn, about 30 ms with SQLite. */
const READ_BLOCK_VALUES = 20_000

/** `readSnapshots` for some ids in blocks: SQLite works synchronously, so one large read would hold up every other request. */
export async function readSnapshotsInBlocks(league: string, type: ExchangeType, since: number | undefined, ids: string[], blockValues = READ_BLOCK_VALUES): Promise<SnapshotRecord[]> {
  const limit = Math.max(1, Math.floor(blockValues / Math.max(1, ids.length)))
  const all: SnapshotRecord[] = []
  let from = since
  while (true) {
    await nextWorkTurn()
    const block = await readSnapshots(league, type, from, ids, { limit })
    for (const snapshot of block) all.push(snapshot)
    if (block.length < limit) return all
    from = block.at(-1)!.t + 1
  }
}

export interface StoredSnapshot {
  league: string
  type: ExchangeType
  t: number
  rates: Record<string, number>
}

type SnapshotListener = (snapshot: StoredSnapshot) => Promise<unknown> | unknown
const snapshotListeners = new Set<SnapshotListener>()

/** Registers a callback that runs after every stored snapshot (errors are logged, never thrown). */
export function onSnapshotStored(listener: SnapshotListener): () => void {
  snapshotListeners.add(listener)
  return () => snapshotListeners.delete(listener)
}

async function notifySnapshotListeners(snapshot: StoredSnapshot) {
  for (const listener of snapshotListeners) {
    try {
      await listener(snapshot)
    } catch (err) {
      serverLog.warn('[snapshot] snapshot listener failed', err)
    }
  }
}

export async function appendSnapshot(record: SnapshotRecord): Promise<void> {
  const { db, tables: { snapshots } } = await useDb()
  const t = snapshotBucket(record.t, snapshotBucketMs(resolveSnapshotIntervalMinutes()))
  const rates = normalizeRates(record.rates)
  const volumes = normalizeVolumes(record.volumes)
  await db
    .insert(snapshots)
    .values({ league: record.league, type: record.type, t, rates, volumes: volumes ?? null, source: null })
    .onConflictDoUpdate({
      target: [snapshots.league, snapshots.type, snapshots.t],
      set: volumes ? { rates, volumes, source: null } : { rates, source: null }
    })

  const cutoff = Date.now() - resolveSnapshotRetentionDays() * SNAPSHOT_DAY_MS
  await db.delete(snapshots).where(and(
    eq(snapshots.league, record.league),
    eq(snapshots.type, record.type),
    lt(snapshots.t, cutoff)
  ))
  bumpHistoryVersion(record.league, record.type)

  if (snapshotListeners.size) await notifySnapshotListeners({ league: record.league, type: record.type, t: record.t, rates })
}

export async function recordSnapshotFromOverview(
  league: string,
  type: ExchangeType,
  lines: Array<CatalogLine & { primaryValue?: number, volumePrimaryValue?: number }>,
  primary?: string,
  coreRates?: Record<string, number>,
  items?: ExchangeItem[],
  options: { catalog?: boolean } = {}
): Promise<void> {
  const rates: Record<string, number> = {}
  const volumes: Record<string, number> = {}
  for (const line of lines) {
    const v = line.primaryValue
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) rates[line.id] = v
    const volume = line.volumePrimaryValue
    if (typeof volume === 'number' && Number.isFinite(volume) && volume > 0) volumes[line.id] = volume
  }
  if (primary) {
    const typicalValues = resolveTypicalCurrencyPrimaryValues({ primary, rates: coreRates ?? {} })
    for (const [id, value] of Object.entries(typicalValues)) {
      if (rates[id] == null) rates[id] = value
    }
    if (rates[primary] == null) rates[primary] = 1
  }
  if (Object.keys(rates).length === 0) return
  await appendSnapshot({
    t: Date.now(),
    league,
    type,
    rates,
    ...(Object.keys(volumes).length ? { volumes } : {})
  })
  if (options.catalog !== false) await recordItemCatalog(league, type, lines, items)
}

/** Best-effort: catalog metadata must never break snapshot ingestion. */
export async function recordItemCatalog(league: string, type: ExchangeType, lines: CatalogLine[], items?: ExchangeItem[]): Promise<void> {
  try {
    await upsertItemCatalog(league, type, lines, items, resolveSnapshotRetentionDays())
  } catch (err) {
    serverLog.warn('[snapshot] failed to update item catalog', err)
  }
}

export function extractVolumePoints(
  snapshots: SnapshotRecord[],
  currencyId: string
): CurrencyPoint[] {
  const points: CurrencyPoint[] = []
  for (const snap of snapshots) {
    const volume = snap.volumes?.[currencyId]
    if (typeof volume !== 'number' || !Number.isFinite(volume) || volume <= 0) continue
    points.push({ t: snap.t, v: volume })
  }
  return points
}

export function extractSeriesPoints(
  snapshots: SnapshotRecord[],
  currencyId: string,
  targetId: string
): CurrencyPoint[] {
  const points: CurrencyPoint[] = []
  for (const snap of snapshots) {
    const coin = snap.rates[currencyId]
    const target = snap.rates[targetId]
    if (!isFinitePositive(coin) || !isFinitePositive(target)) continue
    const v = coin / target
    if (!isFinitePositive(v)) continue
    points.push(snap.source === 'ggg' ? { t: snap.t, v, g: 1 } : { t: snap.t, v })
  }
  return points
}

export function snapshotIntervalLabel(): string {
  return formatSnapshotIntervalLabel(resolveSnapshotIntervalMinutes())
}

function normalizeRates(rates: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!rates || typeof rates !== 'object' || Array.isArray(rates)) return out
  for (const [k, v] of Object.entries(rates as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v
  }
  return out
}

function normalizeVolumes(volumes: unknown): Record<string, number> | undefined {
  if (!volumes || typeof volumes !== 'object' || Array.isArray(volumes)) return undefined
  const out = normalizeRates(volumes)
  return Object.keys(out).length ? out : undefined
}

function pickPositiveNumbers(values: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [id, raw] of Object.entries(values)) {
    const v = typeof raw === 'bigint' ? Number(raw) : raw
    if (isFinitePositive(v)) out[id] = v
  }
  return out
}

function isFinitePositive(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0
}

/** Untracked league/category pairs are deleted once their newest snapshot is older than this (guards against config typos and league switches). */
export const UNRECORDED_SNAPSHOT_GRACE_MS = 7 * SNAPSHOT_DAY_MS

export interface SnapshotPruneResult {
  expiredBefore: number
  removedPairs: Array<{ league: string, type: string }>
}

/**
 * Global cleanup run by the snapshot scheduler: drops snapshots and catalog entries older than the
 * retention for every league/category (also ones nobody writes to anymore), and pairs that are no longer
 * recorded once their newest snapshot passed the grace period. Without `recorded` only the retention applies.
 */
export async function pruneSnapshotStorage(options: {
  recorded?: { leagues: string[], types: string[] }
  now?: number
} = {}): Promise<SnapshotPruneResult> {
  const now = options.now ?? Date.now()
  const { db, tables: { snapshots, itemCatalog } } = await useDb()
  const expiredBefore = now - resolveSnapshotRetentionDays() * SNAPSHOT_DAY_MS
  await db.delete(snapshots).where(lt(snapshots.t, expiredBefore))
  await db.delete(itemCatalog).where(lt(itemCatalog.updatedAt, expiredBefore))

  const removedPairs: SnapshotPruneResult['removedPairs'] = []
  if (options.recorded) {
    const leagues = new Set(options.recorded.leagues)
    const types = new Set(options.recorded.types)
    const pairs = await db
      .select({ league: snapshots.league, type: snapshots.type, latest: max(snapshots.t) })
      .from(snapshots)
      .groupBy(snapshots.league, snapshots.type)
    for (const pair of pairs) {
      if (leagues.has(pair.league) && types.has(pair.type)) continue
      if (pair.latest !== null && Number(pair.latest) >= now - UNRECORDED_SNAPSHOT_GRACE_MS) continue
      await db.delete(snapshots).where(and(eq(snapshots.league, pair.league), eq(snapshots.type, pair.type)))
      await db.delete(itemCatalog).where(and(eq(itemCatalog.league, pair.league), eq(itemCatalog.type, pair.type)))
      bumpHistoryVersion(pair.league, pair.type)
      removedPairs.push({ league: pair.league, type: pair.type })
    }
  }
  return { expiredBefore, removedPairs }
}
