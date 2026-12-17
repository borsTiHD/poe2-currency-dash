import { getExchangeProvider } from '~~/server/utils/providers'
import { fetchCurrentLeagueNames, pickPrimaryCurrentLeague } from '~~/server/utils/providers/poe2scout'
import { readLatestSnapshot, readSnapshots, recordSnapshotFromOverview, resolveSnapshotIntervalMinutes, snapshotIntervalLabel } from '~~/server/utils/snapshotStore'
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

type ExchangeProvider = ReturnType<typeof getExchangeProvider>

function resolveCycleDeadline(startedAt: number, intervalMinutes: number): number {
  const intervalMs = intervalMinutes * 60 * 1000
  return Math.floor(startedAt / intervalMs) * intervalMs + intervalMs
}

function isSnapshotType(value: string): value is ExchangeType {
  return value !== TRACKED_ITEMS_TYPE && (EXCHANGE_TYPES as string[]).includes(value)
}

async function executeExchangeItem(
  provider: ExchangeProvider,
  league: string,
  type: ExchangeType
): Promise<{ ok: boolean, result: SchedulerRunResult, error?: unknown }> {
  const itemStartedAt = Date.now()
  try {
    const data = await provider.fetchExchange(league, type)
    await recordSnapshotFromOverview(league, type, data.lines, data.core.primary, data.core.rates)
    const all = await readSnapshots(league, type)
    return {
      ok: true,
      result: { league, type, ok: true, points: all.length, durationMs: Date.now() - itemStartedAt }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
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
    console.warn('[snapshot] failed to clear retry queue entry', err)
  }
}

async function runRegular(startedAt: number, options: { startup?: boolean } = {}) {
  const config = useRuntimeConfig()
  const leagues = await resolveLeagues(parseList(config.snapshot.leagues, []))
  const types = parseTypes(parseList(config.snapshot.types, ['Currency']))
  const provider = getExchangeProvider()
  const intervalMinutes = resolveSnapshotIntervalMinutes()
  const expiresAt = resolveCycleDeadline(startedAt, intervalMinutes)
  const results: SchedulerRunResult[] = []
  try {
    await pruneExpiredSchedulerRetries(EXCHANGE_SNAPSHOT_TASK, startedAt)
  } catch (err) {
    console.warn('[snapshot] failed to prune expired retry queue entries', err)
  }

  const targets: Array<{ league: string, type: ExchangeType }> = []
  for (const league of leagues) {
    for (const type of types) {
      if (options.startup) {
        const latest = await readLatestSnapshot(league, type)
        if (isTimestampInCurrentInterval(latest?.t, startedAt, intervalMinutes)) continue
      }
      targets.push({ league, type })
    }
  }
  if (options.startup && !targets.length) {
    return {
      result: {
        ranAt: new Date().toISOString(),
        skipped: 'snapshots already present for current interval',
        interval: snapshotIntervalLabel(),
        provider: provider.name,
        leagues,
        results: []
      }
    }
  }
  if (options.startup) {
    console.info(`[snapshot] startup catch-up fetching ${targets.length} target(s) without current snapshot data`)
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
      console.warn('[snapshot] failed to enqueue failed item for retry', err)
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
  await recordSchedulerRunSafely({
    task: EXCHANGE_SNAPSHOT_TASK,
    startedAt,
    finishedAt,
    status: summarizeSchedulerStatus(results),
    details: { provider: provider.name, interval, leagues, types, results }
  })
  return { result: { ranAt: new Date(finishedAt).toISOString(), interval, provider: provider.name, leagues, results } }
}

async function runRetryQueue(startedAt: number) {
  const due = await readDueSchedulerRetries(EXCHANGE_SNAPSHOT_TASK, Date.now())
  if (!due.length) {
    return { result: { ranAt: new Date().toISOString(), retried: 0, results: [] as SchedulerRunResult[] } }
  }
  const provider = getExchangeProvider()
  const results: SchedulerRunResult[] = []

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
      console.warn('[snapshot] failed to reschedule retry queue entry', err)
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
  await recordSchedulerRunSafely({
    task: EXCHANGE_SNAPSHOT_TASK,
    startedAt,
    finishedAt,
    status: summarizeSchedulerStatus(results),
    details: { provider: provider.name, interval, retryRun: true, results }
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
  async run(event): Promise<{ result: ExchangeTaskResult }> {
    const startedAt = Date.now()
    if (event.payload?.retry === true) {
      try {
        return await runRetryQueue(startedAt)
      } catch (err) {
        console.error('[snapshot] exchange retry task failed', err)
        throw err
      }
    }
    try {
      return await runRegular(startedAt, { startup: event.payload?.startup === true })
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
})

async function resolveLeagues(configured: string[]): Promise<string[]> {
  if (configured.length) return configured
  try {
    const current = pickPrimaryCurrentLeague(await fetchCurrentLeagueNames())
    if (current) return [current]
  } catch (err) {
    console.error('[snapshot] failed to resolve current league, falling back to Standard', err)
  }
  return ['Standard']
}

function parseList(value: unknown, fallback: string[]): string[] {
  if (Array.isArray(value)) return value.map(String).map(s => s.trim()).filter(Boolean)
  if (typeof value === 'string') {
    const parts = value.split(',').map(s => s.trim()).filter(Boolean)
    return parts.length ? parts : fallback
  }
  return fallback
}

function parseTypes(values: string[]): ExchangeType[] {
  const allowed = new Set<string>(EXCHANGE_TYPES)
  const filtered = values.filter(v => allowed.has(v) && v !== TRACKED_ITEMS_TYPE) as ExchangeType[]
  return filtered.length ? filtered : ['Currency']
}
