import type { ExchangeType, SnapshotRecord } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { readFirstSnapshot, readSnapshotBefore, readSnapshots, resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'
import { resolveTradeItemIntervalMinutes } from '~~/server/utils/tradeConfig'

const MINUTE_MS = 60_000
/** In the first hours of a league most items were not traded yet; a calculated start snapshot must price this share of the latest items. */
const START_MIN_COVERAGE = 0.8
const START_SEARCH_MS = 4 * 24 * 60 * MINUTE_MS

/** Expected minutes between two snapshots of a category (`TrackedItems` follow the trade interval). */
export function snapshotCadenceMinutes(type: ExchangeType, snapshotIntervalMinutes = resolveSnapshotIntervalMinutes()): number {
  return type === TRACKED_ITEMS_TYPE
    ? Math.max(snapshotIntervalMinutes, resolveTradeItemIntervalMinutes())
    : snapshotIntervalMinutes
}

/**
 * Start snapshot of a change range ending at `latest`: the first snapshot at or after
 * `since`. When the window holds no older snapshot than `latest` (short ranges like
 * `1h` at an hourly cadence), the newest snapshot up to one cadence before `since`
 * is used instead, so the change compares the last two snapshots. A calculated first
 * snapshot from the thin first hours of a league gives way to a more complete one.
 */
export async function readRangeStartSnapshot(
  league: string,
  type: ExchangeType,
  since: number | undefined,
  latest: Pick<SnapshotRecord, 't' | 'rates'> | undefined,
  snapshotIntervalMinutes?: number
): Promise<SnapshotRecord | undefined> {
  if (!latest) return undefined
  const first = await readFirstSnapshot(league, type, since)
  if (first && first.t < latest.t) return first.source === 'ggg' ? readCoveredStart(first, latest) : first
  if (since === undefined) return undefined
  const toleranceMs = snapshotCadenceMinutes(type, snapshotIntervalMinutes) * MINUTE_MS
  const before = Math.min(since, latest.t)
  return readSnapshotBefore(league, type, before, since - toleranceMs)
}

async function readCoveredStart(first: SnapshotRecord, latest: Pick<SnapshotRecord, 't' | 'rates'>): Promise<SnapshotRecord> {
  const ids = Object.keys(latest.rates)
  const covered = (snapshot: SnapshotRecord) => ids.filter(id => snapshot.rates[id] !== undefined).length
  const needed = ids.length * START_MIN_COVERAGE
  if (covered(first) >= needed) return first
  const until = Math.min(latest.t - 1, first.t + START_SEARCH_MS)
  let best = first
  for (const snapshot of await readSnapshots(first.league, first.type, first.t, undefined, { until })) {
    if (covered(snapshot) >= needed) return snapshot
    if (covered(snapshot) > covered(best)) best = snapshot
  }
  return best
}
