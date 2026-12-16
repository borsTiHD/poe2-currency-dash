import type { CurrencyPoint, ExchangeType, SnapshotRecord } from '~~/shared/types/poe'
import { snapshotKey } from '~~/shared/types/constants'

const MAX_POINTS = 2000 // safety cap per league+type (~83 days at hourly)

/**
 * Snapshot persistence using Nitro's unstorage.
 * Configured with an fs driver in nuxt.config.ts (runtime data dir).
 * Each key stores an array of SnapshotRecord for one (league,type).
 */
export async function readSnapshots(league: string, type: ExchangeType): Promise<SnapshotRecord[]> {
  const storage = useStorage('snapshots')
  const data = await storage.getItem<SnapshotRecord[]>(snapshotKey(league, type))
  return Array.isArray(data) ? data : []
}

export async function appendSnapshot(record: SnapshotRecord): Promise<void> {
  const storage = useStorage('snapshots')
  const key = snapshotKey(record.league, record.type)
  const existing = (await storage.getItem<SnapshotRecord[]>(key)) ?? []

  // Deduplicate: if last snapshot is within 30 min, replace it (avoids spam on restarts)
  const last = existing[existing.length - 1]
  let next: SnapshotRecord[]
  if (last && Math.abs(record.t - last.t) < 30 * 60 * 1000) {
    next = [...existing.slice(0, -1), record]
  } else {
    next = [...existing, record]
  }

  // cap size
  if (next.length > MAX_POINTS) {
    next = next.slice(next.length - MAX_POINTS)
  }

  await storage.setItem(key, next)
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
    // primaryValue is "value in primary reference"; cross-rate coin->target
    const v = coin / target
    if (!isFinitePositive(v)) continue
    points.push({ t: snap.t, v })
  }
  return points
}

function isFinitePositive(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0
}
