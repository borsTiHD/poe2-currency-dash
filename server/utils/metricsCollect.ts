import { count, eq, max, sql } from 'drizzle-orm'
import type { SchedulerRunDetails } from '~~/shared/types/poe'
import { resolveDatabaseConfig, useDb } from '~~/server/utils/db'
import { readDatabaseSize } from '~~/server/utils/databaseSize'
import { MetricsCollector } from '~~/server/utils/metrics'
import { resolveExchangeProviderName } from '~~/server/utils/providers'
import { readUpstreamHostStates } from '~~/server/utils/upstreamFetch'
import { readTradeCooldownRemainingMs } from '~~/server/utils/tradeApi'
import { serverLog } from '~~/server/utils/serverLog'

async function collectDatabase(metrics: MetricsCollector, now: number) {
  const { db, tables } = await useDb()

  const snapshotRows = await db
    .select({ league: tables.snapshots.league, type: tables.snapshots.type, count: count(), latest: sql<number | null>`max(case when ${tables.snapshots.source} is null then ${tables.snapshots.t} end)` })
    .from(tables.snapshots)
    .groupBy(tables.snapshots.league, tables.snapshots.type)
  for (const row of snapshotRows) {
    const labels = { league: row.league, type: row.type }
    metrics.gauge('poe2_dash_snapshots', 'Stored snapshots per league and category (including calculated ones).', Number(row.count), labels)
    if (row.latest !== null) {
      metrics.gauge('poe2_dash_snapshot_latest_timestamp_seconds', 'Time of the newest provider snapshot per league and category.', Number(row.latest) / 1000, labels)
      metrics.gauge('poe2_dash_snapshot_age_seconds', 'Age of the newest provider snapshot per league and category.', Math.max(0, now - Number(row.latest)) / 1000, labels)
    }
  }

  const retryRows = await db
    .select({ task: tables.schedulerRetryQueue.task, count: count() })
    .from(tables.schedulerRetryQueue)
    .groupBy(tables.schedulerRetryQueue.task)
  const retryCounts = new Map(retryRows.map(row => [row.task, Number(row.count)]))

  const runs = await db.select().from(tables.schedulerDiagnostics)
  const tasks = new Set([...runs.map(run => run.task), ...retryCounts.keys()])
  for (const task of tasks) {
    metrics.gauge('poe2_dash_scheduler_retry_queue_entries', 'Queued scheduler retries per task.', retryCounts.get(task) ?? 0, { task })
  }
  for (const run of runs) {
    const labels = { task: run.task }
    metrics.gauge('poe2_dash_scheduler_last_run_timestamp_seconds', 'Start of the latest scheduler run.', Number(run.startedAt) / 1000, labels)
    metrics.gauge('poe2_dash_scheduler_last_run_duration_seconds', 'Duration of the latest scheduler run.', Math.max(0, Number(run.finishedAt) - Number(run.startedAt)) / 1000, labels)
    for (const status of ['success', 'partial', 'error', 'skipped'] as const) {
      metrics.gauge('poe2_dash_scheduler_last_run_status', 'Status of the latest scheduler run (1 = current status).', run.status === status ? 1 : 0, { ...labels, status })
    }
    const details = run.details as SchedulerRunDetails | null
    for (const result of details?.results ?? []) {
      const query = result.type ?? result.profileId
      if (!result.league || !query) continue
      metrics.gauge('poe2_dash_scheduler_query_success', 'Result of each query in the latest scheduler run (1 = ok, 0 = failed).', result.ok ? 1 : 0, { task: run.task, league: result.league, query })
    }
  }

  const gggRows = await db
    .select({ league: tables.gggExchangeHours.league, count: count(), latest: max(tables.gggExchangeHours.hour) })
    .from(tables.gggExchangeHours)
    .groupBy(tables.gggExchangeHours.league)
  for (const row of gggRows) {
    const labels = { league: row.league }
    metrics.gauge('poe2_dash_ggg_exchange_hours', 'Stored GGG Currency Exchange hours per league.', Number(row.count), labels)
    if (row.latest !== null) {
      metrics.gauge('poe2_dash_ggg_exchange_latest_hour_timestamp_seconds', 'Start of the newest stored GGG Currency Exchange hour per league.', Number(row.latest) / 1000, labels)
    }
  }

  const alertRows = await db
    .select({ count: count() })
    .from(tables.alertState)
    .where(eq(tables.alertState.active, true))
  metrics.gauge('poe2_dash_alerts_active', 'Alert rules whose condition currently holds (per league).', Number(alertRows[0]?.count ?? 0))
}

/** Renders all metrics in Prometheus text format; failing sources are skipped and reported via poe2_dash_metrics_collect_errors. */
export async function collectMetrics(now = Date.now()): Promise<string> {
  const metrics = new MetricsCollector()
  const config = useRuntimeConfig()
  let dialect: string
  try {
    dialect = resolveDatabaseConfig().dialect
  } catch {
    dialect = 'invalid'
  }
  metrics.gauge('poe2_dash_info', 'Build and configuration info.', 1, {
    version: String(config.public.appVersion ?? ''),
    provider: resolveExchangeProviderName(config.exchangeProvider),
    database: dialect
  })
  metrics.gauge('poe2_dash_process_uptime_seconds', 'Process uptime.', Math.round(process.uptime()))
  metrics.gauge('poe2_dash_process_resident_memory_bytes', 'Resident memory of the server process.', process.memoryUsage().rss)

  for (const state of readUpstreamHostStates(now)) {
    metrics.gauge('poe2_dash_upstream_queue_length', 'Requests waiting for a provider slot per host.', state.queued, { host: state.host })
    metrics.gauge('poe2_dash_upstream_cooldown_seconds', 'Remaining 429 cooldown per provider host.', state.cooldownRemainingMs / 1000, { host: state.host })
  }
  metrics.gauge('poe2_dash_trade_cooldown_seconds', 'Remaining GGG Trade rate-limit cooldown.', readTradeCooldownRemainingMs(now) / 1000)

  let errors = 0
  try {
    const size = await readDatabaseSize()
    metrics.gauge('poe2_dash_database_size_bytes', 'Database size (SQLite: file including the WAL file, PostgreSQL: whole database).', size.totalBytes)
  } catch (err) {
    errors++
    serverLog.warn('[metrics] failed to read the database size', err)
  }
  try {
    await collectDatabase(metrics, now)
  } catch (err) {
    errors++
    serverLog.warn('[metrics] failed to read database metrics', err)
  }
  metrics.gauge('poe2_dash_metrics_collect_errors', 'Metric sources that failed during this scrape.', errors)
  return metrics.render()
}
