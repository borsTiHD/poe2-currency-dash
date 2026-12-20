import type { GggExchangeStatus } from '~~/shared/types/poe'
import {
  GGG_EXCHANGE_TASK,
  lastCompletedGggHour,
  resolveGggExchangeBackfill,
  resolveGggExchangeEnabled,
  resolveGggExchangePairsMode
} from '~~/server/utils/gggExchange'
import { countGggItems, readGggLastRun, readGggLeagueStatuses } from '~~/server/utils/gggExchangeStore'

/** GGG Currency Exchange recording state for `/api/server-info` (no URLs or secrets involved). */
export async function readGggExchangeStatus(now = Date.now()): Promise<GggExchangeStatus> {
  const latestPublishedHour = lastCompletedGggHour(now) * 1000
  const [leagues, items, lastRun] = await Promise.all([
    readGggLeagueStatuses(latestPublishedHour),
    countGggItems(),
    readGggLastRun(GGG_EXCHANGE_TASK)
  ])
  return {
    enabled: resolveGggExchangeEnabled(),
    pairsMode: resolveGggExchangePairsMode(),
    backfill: resolveGggExchangeBackfill(),
    latestPublishedHour,
    items,
    leagues,
    lastRun
  }
}
