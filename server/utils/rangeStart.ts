import type { ExchangeType, SnapshotRecord } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { readFirstSnapshot, readSnapshotBefore, resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'
import { resolveTradeItemIntervalMinutes } from '~~/server/utils/tradeConfig'

const MINUTE_MS = 60_000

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
 * is used instead, so the change compares the last two snapshots.
 */
export async function readRangeStartSnapshot(
  league: string,
  type: ExchangeType,
  since: number | undefined,
  latest: Pick<SnapshotRecord, 't'> | undefined,
  snapshotIntervalMinutes?: number
): Promise<SnapshotRecord | undefined> {
  if (!latest) return undefined
  const first = await readFirstSnapshot(league, type, since)
  if (first && first.t < latest.t) return first
  if (since === undefined) return undefined
  const toleranceMs = snapshotCadenceMinutes(type, snapshotIntervalMinutes) * MINUTE_MS
  const before = Math.min(since, latest.t)
  return readSnapshotBefore(league, type, before, since - toleranceMs)
}
