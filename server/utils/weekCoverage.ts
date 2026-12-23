import { and, asc, eq, gte, inArray } from 'drizzle-orm'
import type { ExchangeType } from '~~/shared/types/poe'
import { rangeModeToMs } from '~~/shared/types/constants'
import { useDb } from '~~/server/utils/db'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'

const HOUR_MS = 60 * 60_000
const WEEK_MS = rangeModeToMs('7d')!
/** The provider trend has one point per day; own snapshots with a longer gap would show less than it. */
const MAX_GAP_MS = 24 * HOUR_MS
/** Missing time at both ends of the week shortens the period the change stands for, so it is kept small. */
const MAX_EDGE_MS = 6 * HOUR_MS
const CACHE_MS = 5 * 60_000

let cache: { key: string, until: number, value: Promise<Record<string, ExchangeType[]>> } | null = null

export function resetWeekCoverageForTests(): void {
  cache = null
}

/** Whether ascending snapshot times describe the 7 days before `now` at least as completely as a daily trend. */
export function coversWeek(times: readonly number[], now: number, intervalMinutes: number): boolean {
  const first = times[0]
  const last = times.at(-1)
  if (first === undefined || last === undefined) return false
  const edge = Math.max(MAX_EDGE_MS, 2 * intervalMinutes * 60_000)
  if (first - (now - WEEK_MS) > edge || now - last > edge) return false
  return times.every((t, index) => index === 0 || t - times[index - 1]! <= MAX_GAP_MS)
}

async function readWeekCoverage(leagues: string[], types: ExchangeType[], now: number): Promise<Record<string, ExchangeType[]>> {
  const { db, tables: { snapshots } } = await useDb()
  const intervalMinutes = resolveSnapshotIntervalMinutes()
  const out: Record<string, ExchangeType[]> = {}
  for (const league of leagues) {
    const rows = await db
      .select({ type: snapshots.type, t: snapshots.t })
      .from(snapshots)
      .where(and(eq(snapshots.league, league), inArray(snapshots.type, types), gte(snapshots.t, now - WEEK_MS)))
      .orderBy(asc(snapshots.type), asc(snapshots.t))
    const times = new Map<string, number[]>()
    for (const row of rows) {
      const list = times.get(row.type)
      if (list) list.push(Number(row.t))
      else times.set(row.type, [Number(row.t)])
    }
    out[league] = types.filter(type => coversWeek(times.get(type) ?? [], now, intervalMinutes))
  }
  return out
}

/** Categories per league whose own snapshots replace the provider's 7 day trend; empty when they cannot be read. */
export async function resolveWeekCoverage(leagues: string[] | null, types: ExchangeType[]): Promise<Record<string, ExchangeType[]>> {
  if (!leagues?.length || !types.length) return {}
  const now = Date.now()
  const key = JSON.stringify([leagues, types, resolveSnapshotIntervalMinutes()])
  if (cache?.key !== key || cache.until <= now) {
    cache = { key, until: now + CACHE_MS, value: readWeekCoverage(leagues, types, now) }
  }
  const current = cache
  try {
    return await current.value
  } catch (error) {
    if (cache === current) cache = null
    serverLog.warn('[snapshot] 7 day coverage could not be read', error)
    return {}
  }
}
