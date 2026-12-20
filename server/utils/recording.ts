import type { ExchangeType, SnapshotRecordingInfo } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { resolveConfiguredSnapshotLeagues, resolveRecordedLeagues } from '~~/server/utils/leagues'
import { resolveSnapshotTypes } from '~~/server/utils/snapshotConfig'
import { resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'
import { resolveTradeEnabled } from '~~/server/utils/tradeConfig'

/** Categories with own snapshot history: POE2_SNAPSHOT_TYPES plus TrackedItems while the trade integration is on. */
export function resolveRecordedTypes(): ExchangeType[] {
  const types = resolveSnapshotTypes()
  return resolveTradeEnabled() ? [...types, TRACKED_ITEMS_TYPE] : types
}

/** League × category pairs this server records snapshots for; everything else is live-only. */
export async function resolveRecordingInfo(): Promise<SnapshotRecordingInfo> {
  return {
    leagues: await resolveRecordedLeagues(),
    types: resolveRecordedTypes(),
    autoLeague: resolveConfiguredSnapshotLeagues().length === 0,
    intervalMinutes: resolveSnapshotIntervalMinutes()
  }
}

export async function isRecordedPair(league: string, type: ExchangeType): Promise<boolean> {
  if (!resolveRecordedTypes().includes(type)) return false
  const leagues = await resolveRecordedLeagues()
  return leagues?.includes(league) ?? false
}
