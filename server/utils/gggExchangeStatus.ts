import type { GggExchangeStatus, GggItemCoverage } from '~~/shared/types/poe'
import {
  GGG_EXCHANGE_TASK,
  lastCompletedGggHour,
  resolveGggExchangeBackfill,
  resolveGggExchangeEnabled,
  resolveGggExchangePairsMode
} from '~~/server/utils/gggExchange'
import { countGggItems, readGggLastRun, readGggLeagueStatuses } from '~~/server/utils/gggExchangeStore'
import { readGggDayBytes } from '~~/server/utils/gggExchangeDays'
import { readGggItemCoverage } from '~~/server/utils/gggItemCoverage'
import { readGggPricesStatus } from '~~/server/utils/gggOverview'
import { GGG_BACKFILL_DELAY_MS, readGggNextRunAt, readGggRunProgress } from '~~/server/utils/gggExchangeTask'
import { resolveGggExchangeLimits, resolveUpstreamLimits } from '~~/server/utils/limits'
import { countCalculatedSnapshots, resolveGapFillState } from '~~/server/utils/snapshotGapFill'
import { resolveSnapshotRetentionDays } from '~~/server/utils/snapshotStore'

/** GGG Currency Exchange recording state for `/api/server-info` (no URLs or secrets involved). */
export async function readGggExchangeStatus(now = Date.now()): Promise<GggExchangeStatus> {
  const latestPublishedHour = lastCompletedGggHour(now) * 1000
  const retentionDays = resolveSnapshotRetentionDays()
  const { maxHoursPerRun } = resolveGggExchangeLimits()
  const lastRun = await readGggLastRun(GGG_EXCHANGE_TASK)
  const loadedLastRun = lastRun?.results.reduce((most, result) => Math.max(most, result.points ?? 0), 0) ?? 0
  const msPerHour = lastRun && loadedLastRun > 0
    ? Math.max(resolveUpstreamLimits().minIntervalMs, lastRun.durationMs / loadedLastRun)
    : resolveUpstreamLimits().minIntervalMs + 1000
  const derivedBytes = await readGggDayBytes()
  const [leagues, items] = await Promise.all([
    readGggLeagueStatuses({ latestPublishedHourMs: latestPublishedHour, retentionDays, msPerHour, maxHoursPerRun, pauseBetweenRunsMs: GGG_BACKFILL_DELAY_MS, derivedBytes }),
    countGggItems()
  ])
  const coverage: GggItemCoverage[] = []
  for (const { league } of leagues) {
    const entry = await readGggItemCoverage(league, now)
    if (entry) coverage.push(entry)
  }
  return {
    enabled: resolveGggExchangeEnabled(),
    running: readGggRunProgress(),
    nextRunAt: readGggNextRunAt(),
    retentionDays,
    totalBytes: leagues.reduce((total, league) => total + league.bytes, 0),
    pairsMode: resolveGggExchangePairsMode(),
    backfill: resolveGggExchangeBackfill(),
    gapFill: { state: resolveGapFillState(), snapshots: await countCalculatedSnapshots() },
    prices: await readGggPricesStatus(now),
    latestPublishedHour,
    items,
    leagues,
    coverage,
    lastRun
  }
}
