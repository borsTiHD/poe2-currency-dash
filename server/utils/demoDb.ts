import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { and, asc, count, desc, eq, gte, max, min } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { migrate } from 'drizzle-orm/node-sqlite/migrator'
import type { ExchangeType, SnapshotRecord } from '~~/shared/types/poe'
import { snapshots } from '~~/server/database/schema'
import { useDb } from '~~/server/utils/db'
import type { SnapshotMeta } from '~~/server/utils/snapshotStore'

const DEMO_LEAGUE = '__demo__'
const DEMO_TYPE: ExchangeType = 'Currency'
const DEMO_INTERVAL_MINUTES = 60
const DEMO_DAYS = 120
const HOUR_MS = 60 * 60 * 1000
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
  const dataDir = process.env.NUXT_DATA_DIR || process.env.NITRO_DATA_DIR || '.data'
  return resolve(process.cwd(), dataDir, 'snapshots-demo.sqlite')
}

function createDemoClient() {
  const path = resolveDemoDbPath()
  mkdirSync(dirname(path), { recursive: true })
  const db = drizzle({ connection: { path } })
  migrate(db, { migrationsFolder: resolve(process.cwd(), 'server/database/migrations') })
  return db
}

let demoDb: ReturnType<typeof createDemoClient> | null = null
let seedPromise: Promise<void> | null = null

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
  trendPerDay: number
  waves: DemoWave[]
}

function buildCurves(baseRates: Record<string, number>): DemoCurve[] {
  return Object.entries(baseRates).map(([id, base]) => {
    const rng = mulberry32(hashString(id))
    return {
      id,
      base,
      trendPerDay: (rng() - 0.5) * 0.004,
      waves: [
        { amp: 0.015 + rng() * 0.025, periodDays: 0.75 + rng() * 1.5, phase: rng() * Math.PI * 2 },
        { amp: 0.02 + rng() * 0.04, periodDays: 5 + rng() * 15, phase: rng() * Math.PI * 2 },
        { amp: 0.03 + rng() * 0.05, periodDays: 30 + rng() * 70, phase: rng() * Math.PI * 2 }
      ]
    }
  })
}

function curveMultiplier(curve: DemoCurve, ageDays: number): number {
  let logMove = curve.trendPerDay * ageDays
  for (const wave of curve.waves) {
    logMove += wave.amp * (
      Math.sin((2 * Math.PI * ageDays) / wave.periodDays + wave.phase) - Math.sin(wave.phase)
    )
  }
  const multiplier = Math.exp(logMove)
  return Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1
}

async function resolveBaseRates(): Promise<Record<string, number>> {
  const baseRates: Record<string, number> = { ...FALLBACK_RATES }
  try {
    const realDb = useDb()
    const [latest] = await realDb
      .select({ rates: snapshots.rates })
      .from(snapshots)
      .where(eq(snapshots.type, 'Currency'))
      .orderBy(desc(snapshots.t))
      .limit(1)
    if (latest?.rates && typeof latest.rates === 'object' && !Array.isArray(latest.rates)) {
      for (const [id, value] of Object.entries(latest.rates)) {
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) baseRates[id] = value
      }
    }
  } catch (err) {
    console.warn('[demo] could not read real snapshots for base rates, using fallback rates', err)
  }
  return baseRates
}

async function seedDemoData(): Promise<void> {
  const db = useDemoDb()
  const [existing] = await db.select({ count: count() }).from(snapshots)
  if (Number(existing?.count ?? 0) > 0) return

  const curves = buildCurves(await resolveBaseRates())
  const end = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
  const totalHours = DEMO_DAYS * 24
  const rows: Array<{ league: string, type: string, t: number, rates: Record<string, number> }> = []

  for (let index = 0; index <= totalHours; index++) {
    const t = end - (totalHours - index) * HOUR_MS
    const ageDays = (end - t) / (24 * HOUR_MS)
    const rates: Record<string, number> = {}
    for (const curve of curves) {
      const value = curve.base * curveMultiplier(curve, ageDays)
      if (Number.isFinite(value) && value > 0) rates[curve.id] = Number(value.toPrecision(6))
    }
    rows.push({ league: DEMO_LEAGUE, type: DEMO_TYPE, t, rates })
  }

  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    await db.insert(snapshots).values(rows.slice(i, i + INSERT_CHUNK))
  }
  console.info(`[demo] seeded ${rows.length} synthetic snapshot rows (${DEMO_DAYS} days, ${DEMO_INTERVAL_MINUTES} min)`)
}

async function ensureDemoData(): Promise<void> {
  if (!seedPromise) {
    seedPromise = seedDemoData().catch((err) => {
      seedPromise = null
      throw err
    })
  }
  await seedPromise
}

function normalizeRates(rates: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!rates || typeof rates !== 'object' || Array.isArray(rates)) return out
  for (const [key, value] of Object.entries(rates as Record<string, unknown>)) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) out[key] = value
  }
  return out
}

export async function readDemoHistory(
  type: ExchangeType,
  since?: number,
  metaOnly = false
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
  const records: SnapshotRecord[] = rows.map(r => ({
    t: Number(r.t),
    league: DEMO_LEAGUE,
    type,
    rates: normalizeRates(r.rates)
  }))
  return { meta, snapshots: records, intervalMinutes: DEMO_INTERVAL_MINUTES }
}
