import type { ExchangeType, SnapshotRecordingInfo } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { resolveConfiguredSnapshotLeagues, resolveRecordedLeagues } from '~~/server/utils/leagues'
import { readGggPricedTypes } from '~~/server/utils/gggOverview'
import { resolveSnapshotTypes } from '~~/server/utils/snapshotConfig'
import { resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveTradeEnabled } from '~~/server/utils/tradeConfig'
import { resolveWeekCoverage } from '~~/server/utils/weekCoverage'

/** Categories with own snapshot history: POE2_SNAPSHOT_TYPES plus TrackedItems while the trade integration is on. */
export function resolveRecordedTypes(): ExchangeType[] {
  const types = resolveSnapshotTypes()
  return resolveTradeEnabled() ? [...types, TRACKED_ITEMS_TYPE] : types
}

/**
 * Categories whose own snapshots show the last 7 days. GGG priced ones always count: their snapshots reach back to
 * the league start, and there is no provider trend to fall back to.
 */
async function resolveWeekCovered(leagues: string[] | null, types: ExchangeType[]): Promise<Record<string, ExchangeType[]>> {
  const covered = { ...await resolveWeekCoverage(leagues, types) }
  try {
    for (const league of leagues ?? []) {
      const priced = await readGggPricedTypes(league)
      if (priced.length) covered[league] = types.filter(type => covered[league]?.includes(type) || priced.includes(type))
    }
  } catch (err) {
    serverLog.warn('[snapshot] GGG priced categories could not be read', err)
  }
  return covered
}

/** League × category pairs this server records snapshots for; everything else is live-only. */
export async function resolveRecordingInfo(): Promise<SnapshotRecordingInfo> {
  const leagues = await resolveRecordedLeagues()
  const types = resolveRecordedTypes()
  return {
    leagues,
    types,
    weekCovered: await resolveWeekCovered(leagues, types),
    autoLeague: resolveConfiguredSnapshotLeagues().length === 0,
    intervalMinutes: resolveSnapshotIntervalMinutes()
  }
}

export async function isRecordedPair(league: string, type: ExchangeType): Promise<boolean> {
  if (!resolveRecordedTypes().includes(type)) return false
  const leagues = await resolveRecordedLeagues()
  return leagues?.includes(league) ?? false
}
