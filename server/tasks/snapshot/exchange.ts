import { getExchangeProvider } from '~~/server/utils/providers'
import { pruneSnapshotStorage, readLatestSnapshot, readSnapshotMeta, recordSnapshotFromOverview, resolveSnapshotIntervalMinutes, snapshotIntervalLabel } from '~~/server/utils/snapshotStore'
import { resolveRecordedTypes } from '~~/server/utils/recording'
import { isTimestampInCurrentInterval } from '~~/server/utils/schedulerStartup'
import { EXCHANGE_TYPES, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import type { ExchangeType, SchedulerRunResult } from '~~/shared/types/poe'
import {
  EXCHANGE_SNAPSHOT_TASK,
  recordSchedulerRunSafely,
  summarizeSchedulerStatus
} from '~~/server/utils/schedulerDiagnostics'
import {
  enqueueSchedulerRetry,
  pruneExpiredSchedulerRetries,
  readDueSchedulerRetries,
  removeSchedulerRetry,
  rescheduleSchedulerRetry
} from '~~/server/utils/schedulerRetryQueue'
import { serverLog } from '~~/server/utils/serverLog'
import { runWithUpstreamPriority } from '~~/server/utils/upstreamFetch'
import { resolveSnapshotTypes } from '~~/server/utils/snapshotConfig'
import { resolveScheduledLeagues } from '~~/server/utils/leagues'
import { findGggMetadataDue, readGggPricedTypes, recordGggSnapshot, rememberProviderMetadata } from '~~/server/utils/gggOverview'

type ExchangeProvider = ReturnType<typeof getExchangeProvider>

function resolveCycleDeadline(startedAt: number, intervalMinutes: number): number {
  const intervalMs = intervalMinutes * 60 * 1000
  return Math.floor(startedAt / intervalMs) * intervalMs + intervalMs
}

function isSnapshotType(value: string): value is ExchangeType {
  return value !== TRACKED_ITEMS_TYPE && (EXCHANGE_TYPES as string[]).includes(value)
}

/**
 * Categories priced from the GGG exchange hours need no provider request, except for new names and icons.
 * Returns false when the provider has to deliver the prices.
 */
async function storeGggPriced(provider: ExchangeProvider, league: string, type: ExchangeType): Promise<boolean> {
  if (!(await readGggPricedTypes(league)).includes(type)) return false
  if ((await findGggMetadataDue(league)).has(type)) {
    try {
      await rememberProviderMetadata(league, type, await provider.fetchExchange(league, type))
    } catch (err) {
      serverLog.warn(`[snapshot] names and icons of ${league}/${type} not refreshed`, { error: err instanceof Error ? err.message : String(err) })
    }
  }
  return recordGggSnapshot(league, type)
}

async function executeExchangeItem(
  provider: ExchangeProvider,
  league: string,
  type: ExchangeType
): Promise<{ ok: boolean, result: SchedulerRunResult, error?: unknown }> {
  const itemStartedAt = Date.now()
  try {
    if (!await storeGggPriced(provider, league, type)) {
      const data = await provider.fetchExchange(league, type)
      serverLog.debug(`[snapshot] fetched ${league}/${type} from ${provider.name}`, {
        lines: data.lines.length,
        durationMs: Date.now() - itemStartedAt
      })
      await recordSnapshotFromOverview(league, type, data.lines, data.core.primary, data.core.rates, data.items)
    }
    const meta = await readSnapshotMeta(league, type)
    const durationMs = Date.now() - itemStartedAt
    serverLog.debug(`[snapshot] stored ${league}/${type}`, { snapshotCount: meta.count, durationMs })
    return {
      ok: true,
      result: { league, type, ok: true, points: meta.count, durationMs }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    serverLog.warn(`[snapshot] fetch failed for ${league}/${type}`, { error: message, durationMs: Date.now() - itemStartedAt })
    return {
      ok: false,
      result: { league, type, ok: false, error: message, durationMs: Date.now() - itemStartedAt },
      error: err
    }
  }
}

async function clearQueuedRetry(league: string, type: string): Promise<void> {
  try {
    await removeSchedulerRetry(EXCHANGE_SNAPSHOT_TASK, league, type)
  } catch (err) {
    serverLog.warn('[snapshot] failed to clear retry queue entry', err)
  }
}

async function runRegular(startedAt: number, options: { startup?: boolean } = {}) {
  const { leagues, resolved: leaguesResolved } = await resolveScheduledLeagues('[snapshot]')
  const types = resolveSnapshotTypes()
  const provider = getExchangeProvider()
  const intervalMinutes = resolveSnapshotIntervalMinutes()
  const expiresAt = resolveCycleDeadline(startedAt, intervalMinutes)
  const results: SchedulerRunResult[] = []
  try {
    await pruneExpiredSchedulerRetries(EXCHANGE_SNAPSHOT_TASK, startedAt)
  } catch (err) {
    serverLog.warn('[snapshot] failed to prune expired retry queue entries', err)
  }
  try {
    const pruned = await pruneSnapshotStorage({
      recorded: leaguesResolved ? { leagues, types: resolveRecordedTypes() } : undefined,
      now: startedAt
    })
    if (pruned.removedPairs.length) {
      serverLog.info('[snapshot] removed snapshots of league/category pairs that are no longer recorded', { pairs: pruned.removedPairs })
    }
  } catch (err) {
    serverLog.warn('[snapshot] failed to prune snapshot storage', err)
  }

  const targets: Array<{ league: string, type: ExchangeType }> = []
  const freshResults: SchedulerRunResult[] = []
  for (const league of leagues) {
    for (const type of types) {
      if (options.startup) {
        const latest = await readLatestSnapshot(league, type)
        if (isTimestampInCurrentInterval(latest?.t, startedAt, intervalMinutes)) {
          freshResults.push({ league, type, ok: true, fresh: true })
          continue
        }
      }
      targets.push({ league, type })
    }
  }
  if (options.startup && !targets.length) {
    const finishedAt = Date.now()
    const interval = snapshotIntervalLabel()
    const skipped = 'snapshots already present for current interval'
    await recordSchedulerRunSafely({
      task: EXCHANGE_SNAPSHOT_TASK,
      startedAt,
      finishedAt,
      status: 'skipped',
      details: { provider: provider.name, interval, leagues, types, skipped, results: freshResults }
    })
    serverLog.info('[snapshot] startup check skipped: snapshots already present for current interval', {
      provider: provider.name,
      leagues,
      types: types.length,
      intervalMinutes
    })
    return {
      result: {
        ranAt: new Date(finishedAt).toISOString(),
        skipped,
        interval,
        provider: provider.name,
        leagues,
        results: freshResults
      }
    }
  }
  if (options.startup) {
    serverLog.info(`[snapshot] startup catch-up fetching ${targets.length} target(s) without current snapshot data`, {
      targets,
      provider: provider.name,
      intervalMinutes
    })
  } else {
    serverLog.debug('[snapshot] exchange run started', {
      provider: provider.name,
      leagues,
      types,
      targets: targets.length,
      intervalMinutes
    })
  }

  for (const { league, type } of targets) {
    const outcome = await executeExchangeItem(provider, league, type)
    if (outcome.ok) {
      await clearQueuedRetry(league, type)
      results.push(outcome.result)
      continue
    }
    let queueResult: Awaited<ReturnType<typeof enqueueSchedulerRetry>> | null = null
    try {
      queueResult = await enqueueSchedulerRetry({
        task: EXCHANGE_SNAPSHOT_TASK,
        league,
        queryKey: type,
        error: outcome.error,
        errorMessage: outcome.result.error ?? 'Unknown error',
        expiresAt
      })
    } catch (err) {
      serverLog.warn('[snapshot] failed to enqueue failed item for retry', err)
    }
    results.push({
      ...outcome.result,
      attempts: queueResult?.attempts,
      queued: queueResult?.queued ?? false,
      nextRetryAt: queueResult?.nextRetryAt ?? undefined
    })
  }

  const finishedAt = Date.now()
  const interval = snapshotIntervalLabel()
  const reportedResults = options.startup ? [...freshResults, ...results] : results
  const status = summarizeSchedulerStatus(reportedResults)
  await recordSchedulerRunSafely({
    task: EXCHANGE_SNAPSHOT_TASK,
    startedAt,
    finishedAt,
    status,
    intervalMinutes,
    details: { provider: provider.name, interval, leagues, types, results: reportedResults }
  })
  serverLog.info(`[snapshot] exchange run finished (${status})`, {
    provider: provider.name,
    interval,
    durationMs: finishedAt - startedAt,
    results: reportedResults.map(result => ({
      league: result.league,
      type: result.type,
      ok: result.ok,
      points: result.points,
      durationMs: result.durationMs,
      queued: result.queued,
      error: result.error
    }))
  })
  return { result: { ranAt: new Date(finishedAt).toISOString(), interval, provider: provider.name, leagues, results: reportedResults } }
}

async function runRetryQueue(startedAt: number) {
  const due = await readDueSchedulerRetries(EXCHANGE_SNAPSHOT_TASK, Date.now())
  if (!due.length) {
    serverLog.debug('[snapshot] exchange retry queue empty')
    return { result: { ranAt: new Date().toISOString(), retried: 0, results: [] as SchedulerRunResult[] } }
  }
  const provider = getExchangeProvider()
  const results: SchedulerRunResult[] = []
  serverLog.info(`[snapshot] processing ${due.length} queued exchange retry(s)`, {
    items: due.map(item => ({ league: item.league, type: item.queryKey, attempts: item.attempts }))
  })

  for (const item of due) {
    if (!isSnapshotType(item.queryKey)) {
      await clearQueuedRetry(item.league, item.queryKey)
      continue
    }
    const outcome = await executeExchangeItem(provider, item.league, item.queryKey)
    if (outcome.ok) {
      await clearQueuedRetry(item.league, item.queryKey)
      results.push({
        ...outcome.result,
        retried: true,
        attempts: item.attempts + 1,
        queued: false
      })
      continue
    }
    let rescheduled: Awaited<ReturnType<typeof rescheduleSchedulerRetry>> | null = null
    try {
      rescheduled = await rescheduleSchedulerRetry(item, outcome.error, outcome.result.error ?? 'Unknown error')
    } catch (err) {
      serverLog.warn('[snapshot] failed to reschedule retry queue entry', err)
    }
    results.push({
      ...outcome.result,
      retried: true,
      attempts: rescheduled?.attempts ?? item.attempts + 1,
      queued: rescheduled?.queued ?? false,
      nextRetryAt: rescheduled?.nextRetryAt ?? undefined
    })
  }

  if (!results.length) {
    return { result: { ranAt: new Date().toISOString(), retried: 0, results } }
  }
  const finishedAt = Date.now()
  const interval = snapshotIntervalLabel()
  const status = summarizeSchedulerStatus(results)
  await recordSchedulerRunSafely({
    task: EXCHANGE_SNAPSHOT_TASK,
    startedAt,
    finishedAt,
    status,
    intervalMinutes: resolveSnapshotIntervalMinutes(),
    details: { provider: provider.name, interval, retryRun: true, results }
  })
  serverLog.info(`[snapshot] exchange retry run finished (${status})`, {
    durationMs: finishedAt - startedAt,
    retried: results.length,
    results: results.map(result => ({
      league: result.league,
      type: result.type,
      ok: result.ok,
      attempts: result.attempts,
      queued: result.queued,
      nextRetryAt: result.nextRetryAt,
      error: result.error
    }))
  })
  return { result: { ranAt: new Date(finishedAt).toISOString(), interval, provider: provider.name, retried: results.length, results } }
}

interface ExchangeTaskResult {
  ranAt: string
  skipped?: string
  interval?: string
  provider?: string
  leagues?: string[]
  retried?: number
  results: SchedulerRunResult[]
}

export default defineTask<ExchangeTaskResult>({
  meta: {
    name: 'snapshot:exchange',
    description: 'Fetch current exchange rates from the configured provider and store a local snapshot for long-term history'
  },
  run(event): Promise<{ result: ExchangeTaskResult }> {
    return runWithUpstreamPriority('scheduler', () => runExchangeTask(event.payload))
  }
})

async function runExchangeTask(payload: Record<string, unknown> | undefined): Promise<{ result: ExchangeTaskResult }> {
  const startedAt = Date.now()
  if (payload?.retry === true) {
    try {
      return await runRetryQueue(startedAt)
    } catch (err) {
      serverLog.error('[snapshot] exchange retry task failed', err)
      throw err
    }
  }
  try {
    return await runRegular(startedAt, { startup: payload?.startup === true })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await recordSchedulerRunSafely({
      task: EXCHANGE_SNAPSHOT_TASK,
      startedAt,
      status: 'error',
      details: { error: message, results: [] }
    })
    throw err
  }
}
