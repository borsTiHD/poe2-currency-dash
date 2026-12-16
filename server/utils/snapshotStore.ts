import { and, asc, count, eq, inArray } from 'drizzle-orm'
import type { CurrencyPoint, ExchangeType, SnapshotRecord } from '~~/shared/types/poe'
import { SNAPSHOT_MAX_POINTS, snapshotBucket } from '~~/shared/types/constants'
import { useDb } from '~~/server/utils/db'
import { snapshots } from '~~/server/database/schema'

type SnapshotRow = {
  league: string
  type: string
  t: number
  rates: Record<string, number>
}

function toRecord(row: SnapshotRow): SnapshotRecord {
  return { t: Number(row.t), league: row.league, type: row.type as ExchangeType, rates: normalizeRates(row.rates) }
}

export async function readSnapshots(league: string, type: ExchangeType): Promise<SnapshotRecord[]> {
  const db = useDb()
  const rows = await db
    .select()
    .from(snapshots)
    .where(and(eq(snapshots.league, league), eq(snapshots.type, type)))
    .orderBy(asc(snapshots.t))
  return rows.map(row => toRecord(row as SnapshotRow))
}

export async function appendSnapshot(record: SnapshotRecord): Promise<void> {
  const db = useDb()
  const t = snapshotBucket(record.t)
  const rates = normalizeRates(record.rates)
  await db
    .insert(snapshots)
    .values({ league: record.league, type: record.type, t, rates })
    .onConflictDoUpdate({
      target: [snapshots.league, snapshots.type, snapshots.t],
      set: { rates }
    })

  const total = Number((await db.select({ value: count() }).from(snapshots)
    .where(and(eq(snapshots.league, record.league), eq(snapshots.type, record.type))))[0]?.value ?? 0)
  if (total > SNAPSHOT_MAX_POINTS) {
    const overflow = total - SNAPSHOT_MAX_POINTS
    const oldRows = await db
      .select({ t: snapshots.t })
      .from(snapshots)
      .where(and(eq(snapshots.league, record.league), eq(snapshots.type, record.type)))
      .orderBy(asc(snapshots.t))
      .limit(overflow)
    if (oldRows.length) {
      await db.delete(snapshots).where(and(
        eq(snapshots.league, record.league),
        eq(snapshots.type, record.type),
        inArray(snapshots.t, oldRows.map(r => r.t))
      ))
    }
  }
}

export async function recordSnapshotFromOverview(
  league: string,
  type: ExchangeType,
  lines: Array<{ id: string, primaryValue?: number }>,
  primary?: string
): Promise<void> {
  const rates: Record<string, number> = {}
  for (const line of lines) {
    const v = line.primaryValue
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) rates[line.id] = v
  }
  if (primary && rates[primary] == null) rates[primary] = 1
  if (Object.keys(rates).length === 0) return
  await appendSnapshot({ t: Date.now(), league, type, rates })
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
    points.push({ t: snap.t, v })
  }
  return points
}

export function snapshotIntervalLabel(): string {
  return '30 min'
}

function normalizeRates(rates: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!rates || typeof rates !== 'object' || Array.isArray(rates)) return out
  for (const [k, v] of Object.entries(rates as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v
  }
  return out
}

function isFinitePositive(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0
}
