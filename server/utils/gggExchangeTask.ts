import type { GggExchangeRunProgress, SchedulerRunResult } from '~~/shared/types/poe'
import { SNAPSHOT_DAY_MS } from '~~/shared/types/constants'
import {
  GGG_EXCHANGE_FIRST_HOUR,
  GGG_EXCHANGE_TASK,
  extractGggLeaguePairs,
  fetchGggExchangeHour,
  findGggLeagueStartHour,
  gggMarketsHaveLeague,
  lastCompletedGggHour,
  resolveGggExchangeBackfill,
  resolveGggExchangeEnabled,
  resolveGggExchangePairsMode
} from '~~/server/utils/gggExchange'
import {
  ensureGggItemIndexes,
  pruneGggExchange,
  readGggLeagueCursor,
  storeGggExchangeHour,
  toStoredGggRows
} from '~~/server/utils/gggExchangeStore'
import { pruneGggItemDays, rollupGggDays } from '~~/server/utils/gggExchangeDays'
import { resolveGggExchangeLimits } from '~~/server/utils/limits'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'
import { recordSchedulerRunSafely } from '~~/server/utils/schedulerDiagnostics'
import { UNRECORDED_SNAPSHOT_GRACE_MS, resolveSnapshotRetentionDays } from '~~/server/utils/snapshotStore'
import { serverLog } from '~~/server/utils/serverLog'
import { refreshGggPrices } from '~~/server/utils/gggOverview'
import { fillSnapshotGaps } from '~~/server/utils/snapshotGapFill'

const HOUR_SECONDS = 3600
export const GGG_BACKFILL_DELAY_MS = 10_000

export interface GggHoursStoredEvent {
  league: string
  /** Start of the newest stored hour (epoch ms). */
  latestHour: number
}

type GggHoursStoredListener = (event: GggHoursStoredEvent) => unknown

const storedListeners = new Set<GggHoursStoredListener>()

/** Called once per league after a run stored new hours and caught up with the published hours (never during a backfill). */
export function onGggHoursStored(listener: GggHoursStoredListener): () => void {
  storedListeners.add(listener)
  return () => storedListeners.delete(listener)
}

async function notifyStoredListeners(leagues: string[]): Promise<void> {
  if (!storedListeners.size) return
  for (const league of leagues) {
    const latestHour = await readGggLeagueCursor(league)
    if (latestHour === null) continue
    for (const listener of storedListeners) {
      try {
        await listener({ league, latestHour })
      } catch (err) {
        serverLog.warn('[ggg-exchange] stored hours listener failed', err)
      }
    }
  }
}
const ERROR_DELAY_MS = 5 * 60_000
const HOUR_MS = HOUR_SECONDS * 1000

/** Next run after the coming full hour plus the publication delay of the GGG exchange. */
export function nextGggExchangeRunAt(now: number, availabilityDelayMs: number): number {
  const next = Math.floor((now - availabilityDelayMs) / HOUR_MS) * HOUR_MS + HOUR_MS + availabilityDelayMs
  return next > now ? next : next + HOUR_MS
}

export function gggExchangeDelayAfter(result: GggExchangeTaskResult | null, now: number, availabilityDelayMs: number): number {
  if (result?.status === 'error') return ERROR_DELAY_MS
  if (result?.behind) return GGG_BACKFILL_DELAY_MS
  return Math.max(1000, nextGggExchangeRunAt(now, availabilityDelayMs) - now)
}

let runProgress: GggExchangeRunProgress | null = null
let nextRunAt: number | null = null

/** Progress of the run in this process, for the server info page. */
export function readGggRunProgress(): GggExchangeRunProgress | null {
  return runProgress ? { ...runProgress } : null
}

export function readGggNextRunAt(): number | null {
  return nextRunAt
}

export function setGggNextRunAt(at: number | null): void {
  nextRunAt = at
}

export interface GggExchangeTaskResult {
  status: 'disabled' | 'skipped' | 'ok' | 'error'
  /** True when published hours are still missing after this run (backfill continues soon). */
  behind: boolean
  fetchedHours: number
  error?: string
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function retentionStartHour(now: number): number {
  const since = Math.ceil((now - resolveSnapshotRetentionDays() * SNAPSHOT_DAY_MS) / 1000 / HOUR_SECONDS) * HOUR_SECONDS
  return Math.max(GGG_EXCHANGE_FIRST_HOUR, since)
}

async function resolveStartHour(league: string, latest: number, now: number): Promise<number> {
  const cursor = await readGggLeagueCursor(league)
  const floor = retentionStartHour(now)
  if (cursor !== null) return Math.max(floor, cursor / 1000 + HOUR_SECONDS)
  if (!resolveGggExchangeBackfill()) return latest
  const start = await findGggLeagueStartHour(league, floor, latest, async (hour) => {
    const { markets } = await fetchGggExchangeHour(hour)
    return gggMarketsHaveLeague(markets, league)
  })
  if (start === null) {
    serverLog.info(`[ggg-exchange] league ${league} has no exchange data in the latest hour; recording from now on`)
    return latest
  }
  serverLog.info(`[ggg-exchange] backfilling ${league} from ${new Date(start * 1000).toISOString()}`)
  return start
}

/**
 * One run of the GGG Currency Exchange task: stores every published hour after each recorded league's
 * newest stored hour (first run: from the league start, bounded by the retention), at most
 * `maxHoursPerRun` hours, so a long backfill is spread over several quick runs.
 */
export async function runGggExchangeTask(now = Date.now()): Promise<GggExchangeTaskResult> {
  if (!resolveGggExchangeEnabled()) return { status: 'disabled', behind: false, fetchedHours: 0 }
  const startedAt = Date.now()
  try {
    return await runGggExchange(now, startedAt)
  } finally {
    runProgress = null
  }
}

async function runGggExchange(now: number, startedAt: number): Promise<GggExchangeTaskResult> {
  const leagues = await resolveRecordedLeagues()
  if (!leagues?.length) {
    await recordSchedulerRunSafely({ task: GGG_EXCHANGE_TASK, startedAt, status: 'skipped', details: { skipped: 'noLeague', results: [] } })
    return { status: 'skipped', behind: false, fetchedHours: 0 }
  }

  const latest = lastCompletedGggHour(now)
  const mode = resolveGggExchangePairsMode()
  const { maxHoursPerRun } = resolveGggExchangeLimits()
  const stored = new Map(leagues.map(league => [league, 0]))
  let fetchedHours = 0
  let error: string | undefined
  let behind: boolean

  try {
    const retentionMs = resolveSnapshotRetentionDays() * SNAPSHOT_DAY_MS
    const pruned = await pruneGggExchange({
      now,
      retentionMs,
      graceMs: UNRECORDED_SNAPSHOT_GRACE_MS,
      recordedLeagues: leagues
    })
    await pruneGggItemDays({ before: now - retentionMs, leagues: pruned.removedLeagues })
    runProgress = { startedAt, phase: 'searching', currentHour: null, fetchedHours: 0, plannedHours: 0 }
    const startHours = new Map<string, number>()
    for (const league of leagues) startHours.set(league, await resolveStartHour(league, latest, now))
    const from = Math.min(...startHours.values())
    runProgress = { ...runProgress, phase: 'loading', plannedHours: Math.max(0, Math.min(maxHoursPerRun, (latest - from) / HOUR_SECONDS + 1)) }
    let hour = from
    for (; hour <= latest && fetchedHours < maxHoursPerRun; hour += HOUR_SECONDS) {
      const due = leagues.filter(league => (startHours.get(league) ?? latest) <= hour)
      if (!due.length) continue
      runProgress = { ...runProgress, currentHour: hour * 1000 }
      const { markets } = await fetchGggExchangeHour(hour)
      fetchedHours++
      runProgress = { ...runProgress, fetchedHours }
      const byLeague = extractGggLeaguePairs(markets, due, mode)
      const index = await ensureGggItemIndexes([...byLeague.values()].flatMap(rows => rows.flatMap(row => [row.a, row.b])))
      for (const league of due) {
        await storeGggExchangeHour(league, hour * 1000, toStoredGggRows(byLeague.get(league) ?? [], index))
        stored.set(league, (stored.get(league) ?? 0) + 1)
      }
    }
    behind = hour <= latest
    for (const league of leagues) await rollupGggDays(league)
  } catch (err) {
    error = errorMessage(err)
    behind = true
    serverLog.warn('[ggg-exchange] run failed', { error, fetchedHours })
  }

  const results: SchedulerRunResult[] = leagues.map(league => ({
    league,
    ok: !error,
    points: stored.get(league) ?? 0,
    ...(error ? { error } : {})
  }))
  await recordSchedulerRunSafely({
    task: GGG_EXCHANGE_TASK,
    startedAt,
    details: { leagues, results, ...(error ? { error } : {}) }
  })
  if (fetchedHours) serverLog.info(`[ggg-exchange] stored ${fetchedHours} hour(s)${behind && !error ? ', more to backfill' : ''}`)
  if (!error && !behind) {
    runProgress = null
    const updated = leagues.filter(league => (stored.get(league) ?? 0) > 0)
    try {
      await refreshGggPrices(updated)
    } catch (err) {
      serverLog.warn('[ggg-exchange] updating prices failed', err)
    }
    await notifyStoredListeners(updated)
    try {
      await fillSnapshotGaps(now)
    } catch (err) {
      serverLog.warn('[ggg-exchange] filling missing snapshots failed', err)
    }
  }
  return { status: error ? 'error' : 'ok', behind, fetchedHours, ...(error ? { error } : {}) }
}
