import { mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { and, asc, count, desc, eq, gte, lt, max, min } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { migrate } from 'drizzle-orm/node-sqlite/migrator'
import type { ExchangeType, SnapshotRecord } from '~~/shared/types/poe'
import { snapshots } from '~~/server/database/sqlite/schema'
import { databaseMigrationsFolder, useDb } from '~~/server/utils/db'
import type { SnapshotMeta } from '~~/server/utils/snapshotStore'
import { serverLog } from '~~/server/utils/serverLog'

const DEMO_LEAGUE = '__demo__'
const DEMO_TYPE: ExchangeType = 'Currency'
const DEMO_INTERVAL_MINUTES = 60
const DEMO_DAYS = 120
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const INSERT_CHUNK = 250

const FALLBACK_RATES: Record<string, number> = {
  divine: 1,
  exalted: 0.0044,
  chaos: 0.032,
  vaal: 0.0044,
  annul: 0.0044,
  mirror: 160000,
  regal: 0.002,
  alch: 0.002,
  aug: 0.001,
  transmute: 0.001,
  chance: 0.0005
}

function resolveDemoDbPath(): string {
  const configured = process.env.NUXT_DEMO_DATABASE_PATH?.trim()
  if (configured) return resolve(process.cwd(), configured)
  return join(tmpdir(), 'poe2-currency-dash', 'snapshots-demo.sqlite')
}

function resetDemoDbFile(path: string): void {
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(`${path}${suffix}`, { force: true })
  }
}

function createDemoClient() {
  const path = resolveDemoDbPath()
  mkdirSync(dirname(path), { recursive: true })
  const migrationsFolder = databaseMigrationsFolder('sqlite')
  const db = drizzle({ connection: { path } })
  try {
    migrate(db, { migrationsFolder })
  } catch (err) {
    serverLog.warn('[demo] could not migrate existing demo database, recreating it', err)
    db.$client.close()
    resetDemoDbFile(path)
    const freshDb = drizzle({ connection: { path } })
    migrate(freshDb, { migrationsFolder })
    return freshDb
  }
  return db
}

let demoDb: ReturnType<typeof createDemoClient> | null = null
let refreshPromise: Promise<void> | null = null

function useDemoDb() {
  if (!demoDb) demoDb = createDemoClient()
  return demoDb
}

function hashString(value: string): number {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function mulberry32(seed: number): () => number {
  let state = seed | 0
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface DemoWave {
  amp: number
  periodDays: number
  phase: number
}

interface DemoCurve {
  id: string
  base: number
  waves: DemoWave[]
  volumeBase: number
  volumePhase: number
}

function buildCurves(baseRates: Record<string, number>): DemoCurve[] {
  return Object.entries(baseRates).map(([id, base]) => {
    const rng = mulberry32(hashString(id))
    const waves: DemoWave[] = [
      { amp: 0.015 + rng() * 0.025, periodDays: 0.75 + rng() * 1.5, phase: rng() * Math.PI * 2 },
      { amp: 0.02 + rng() * 0.04, periodDays: 5 + rng() * 15, phase: rng() * Math.PI * 2 },
      { amp: 0.03 + rng() * 0.05, periodDays: 30 + rng() * 70, phase: rng() * Math.PI * 2 },
      { amp: 0.02 + rng() * 0.04, periodDays: 90 + rng() * 120, phase: rng() * Math.PI * 2 }
    ]
    const volumeBase = 50 * (1 + rng() * 20)
    const volumePhase = rng() * Math.PI * 2
    return { id, base, waves, volumeBase, volumePhase }
  })
}

function curveMultiplier(curve: DemoCurve, t: number): number {
  const days = t / DAY_MS
  let logMove = 0
  for (const wave of curve.waves) {
    const fraction = ((days / wave.periodDays) % 1 + 1) % 1
    logMove += wave.amp * Math.sin(2 * Math.PI * fraction + wave.phase)
  }
  const multiplier = Math.exp(logMove)
  return Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1
}

function ratesAt(curves: DemoCurve[], t: number): Record<string, number> {
  const rates: Record<string, number> = {}
  for (const curve of curves) {
    const value = curve.base * curveMultiplier(curve, t)
    if (Number.isFinite(value) && value > 0) rates[curve.id] = Number(value.toPrecision(6))
  }
  return rates
}

function volumesAt(curves: DemoCurve[], t: number): Record<string, number> {
  const volumes: Record<string, number> = {}
  const days = t / DAY_MS
  for (const curve of curves) {
    const fraction = ((days / 6) % 1 + 1) % 1
    const factor = 0.65 + 0.35 * Math.sin(2 * Math.PI * fraction + curve.volumePhase)
    const value = curve.volumeBase * factor
    if (Number.isFinite(value) && value > 0) volumes[curve.id] = Number(value.toPrecision(4))
  }
  return volumes
}

async function resolveBaseRates(): Promise<Record<string, number>> {
  const baseRates: Record<string, number> = { ...FALLBACK_RATES }
  try {
    const { db: realDb, tables } = await useDb()
    const [latest] = await realDb
      .select({ rates: tables.snapshots.rates })
      .from(tables.snapshots)
      .where(eq(tables.snapshots.type, 'Currency'))
      .orderBy(desc(tables.snapshots.t))
      .limit(1)
    if (latest?.rates && typeof latest.rates === 'object' && !Array.isArray(latest.rates)) {
      for (const [id, value] of Object.entries(latest.rates)) {
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) baseRates[id] = value
      }
    }
  } catch (err) {
    serverLog.warn('[demo] could not read real snapshots for base rates, using fallback rates', err)
  }
  return baseRates
}

function normalizeRates(rates: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!rates || typeof rates !== 'object' || Array.isArray(rates)) return out
  for (const [key, value] of Object.entries(rates as Record<string, unknown>)) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) out[key] = value
  }
  return out
}

interface DemoRow {
  league: string
  type: string
  t: number
  rates: Record<string, number>
  volumes: Record<string, number>
}

function buildRows(curves: DemoCurve[], fromT: number, toT: number): DemoRow[] {
  const rows: DemoRow[] = []
  for (let t = fromT; t <= toT; t += HOUR_MS) {
    rows.push({
      league: DEMO_LEAGUE,
      type: DEMO_TYPE,
      t,
      rates: ratesAt(curves, t),
      volumes: volumesAt(curves, t)
    })
  }
  return rows
}

async function insertRows(db: ReturnType<typeof useDemoDb>, rows: DemoRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    await db.insert(snapshots).values(rows.slice(i, i + INSERT_CHUNK))
  }
}

async function fullSeed(db: ReturnType<typeof useDemoDb>, endT: number): Promise<void> {
  const startedAt = Date.now()
  const curves = buildCurves(await resolveBaseRates())
  const startT = endT - DEMO_DAYS * DAY_MS
  await db.delete(snapshots).where(and(eq(snapshots.league, DEMO_LEAGUE), eq(snapshots.type, DEMO_TYPE)))
  const rows = buildRows(curves, startT, endT)
  await insertRows(db, rows)
  serverLog.info(`[demo] seeded ${rows.length} synthetic snapshot rows (${DEMO_DAYS} days, ${DEMO_INTERVAL_MINUTES} min) in ${Date.now() - startedAt} ms`)
}

async function refreshDemoData(): Promise<void> {
  const db = useDemoDb()
  const baseCondition = and(eq(snapshots.league, DEMO_LEAGUE), eq(snapshots.type, DEMO_TYPE))
  const currentBucket = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
  const [meta] = await db
    .select({ count: count(), latest: max(snapshots.t) })
    .from(snapshots)
    .where(baseCondition)
  const rowCount = Number(meta?.count ?? 0)
  const latestT = meta?.latest == null ? null : Number(meta.latest)
  const oldestAllowed = currentBucket - DEMO_DAYS * DAY_MS

  if (
    !rowCount
    || latestT === null
    || latestT < oldestAllowed
    || latestT > currentBucket + HOUR_MS
  ) {
    await fullSeed(db, currentBucket)
    return
  }

  if (latestT < currentBucket) {
    const [latestRow] = await db
      .select({ rates: snapshots.rates })
      .from(snapshots)
      .where(and(baseCondition, eq(snapshots.t, latestT)))
      .limit(1)
    const existingLatest = normalizeRates(latestRow?.rates)
    const baseRates = await resolveBaseRates()
    const mergedBases: Record<string, number> = { ...baseRates, ...existingLatest }
    const curves = buildCurves(mergedBases)
    for (const curve of curves) {
      const existingValue = existingLatest[curve.id]
      if (existingValue !== undefined && existingValue > 0) {
        const multiplier = curveMultiplier(curve, latestT)
        if (multiplier > 0) curve.base = existingValue / multiplier
      }
    }
    const startedAt = Date.now()
    const rows = buildRows(curves, latestT + HOUR_MS, currentBucket)
    await insertRows(db, rows)
    serverLog.info(`[demo] appended ${rows.length} synthetic snapshot row(s) to keep demo history fresh in ${Date.now() - startedAt} ms`)
  }

  await db.delete(snapshots).where(and(baseCondition, lt(snapshots.t, oldestAllowed)))
}

async function ensureDemoData(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = refreshDemoData()
      .catch((err) => {
        refreshPromise = null
        throw err
      })
      .finally(() => {
        refreshPromise = null
      })
  }
  await refreshPromise
}

function buildMissingCurves(ids: string[]): DemoCurve[] {
  const baseRates: Record<string, number> = {}
  for (const id of ids) {
    const hash = hashString(id)
    baseRates[id] = 0.01 * (1 + (hash % 10000) / 1000)
  }
  return buildCurves(baseRates)
}

export async function readDemoHistory(
  type: ExchangeType,
  since?: number,
  metaOnly = false,
  requestedIds: string[] = []
): Promise<{ meta: SnapshotMeta, snapshots: SnapshotRecord[], intervalMinutes: number }> {
  await ensureDemoData()
  const db = useDemoDb()
  const baseCondition = and(eq(snapshots.league, DEMO_LEAGUE), eq(snapshots.type, DEMO_TYPE))
  const [row] = await db
    .select({ count: count(), from: min(snapshots.t), to: max(snapshots.t) })
    .from(snapshots)
    .where(baseCondition)
  const meta: SnapshotMeta = {
    count: Number(row?.count ?? 0),
    availableFrom: row?.from == null ? undefined : Number(row.from),
    availableTo: row?.to == null ? undefined : Number(row.to)
  }
  if (metaOnly) return { meta, snapshots: [], intervalMinutes: DEMO_INTERVAL_MINUTES }

  const conditions = [baseCondition]
  if (since !== undefined) conditions.push(gte(snapshots.t, since))
  const rows = await db
    .select()
    .from(snapshots)
    .where(and(...conditions))
    .orderBy(asc(snapshots.t))
  const records: SnapshotRecord[] = rows.map((r) => {
    const volumes = normalizeRates(r.volumes)
    return {
      t: Number(r.t),
      league: DEMO_LEAGUE,
      type,
      rates: normalizeRates(r.rates),
      ...(Object.keys(volumes).length ? { volumes } : {})
    }
  })
  if (requestedIds.length && records.length) {
    const existingIds = new Set(Object.keys(records[0]!.rates))
    const missingIds = Array.from(new Set(requestedIds)).filter(id => !existingIds.has(id))
    if (missingIds.length) {
      const curves = buildMissingCurves(missingIds)
      for (const record of records) {
        Object.assign(record.rates, ratesAt(curves, record.t))
        record.volumes = { ...(record.volumes ?? {}), ...volumesAt(curves, record.t) }
      }
    }
  }
  return { meta, snapshots: records, intervalMinutes: DEMO_INTERVAL_MINUTES }
}
