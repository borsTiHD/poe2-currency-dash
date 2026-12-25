import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { installNitroGlobals, installRequestGlobals, useTempDatabase } from './helpers/nitro'

const db = useTempDatabase('metrics')
const runtime = {
  public: { appVersion: '1.2.3' },
  exchangeProvider: 'poe.ninja',
  metrics: { enabled: true as unknown, token: '' },
  snapshot: { intervalMinutes: 60, retentionDays: 125, leagues: 'Rise' },
  trade: { enabled: false }
}
installNitroGlobals(runtime)
installRequestGlobals()

const { incCounter, renderFamilies, resetMetricsForTests, MAX_SERIES_PER_METRIC, MetricsCollector } = await import('~~/server/utils/metrics')
const { isMetricsRequestAuthorized } = await import('~~/server/utils/metricsConfig')
const { appendSnapshot } = await import('~~/server/utils/snapshotStore')
const { recordSchedulerRun } = await import('~~/server/utils/schedulerDiagnostics')
const { enqueueSchedulerRetry } = await import('~~/server/utils/schedulerRetryQueue')
const handler = (await import('~~/server/routes/metrics.get')).default as unknown as (event: unknown) => Promise<string>

interface TestEvent {
  requestHeaders?: Record<string, string>
  headers?: Record<string, unknown>
}

beforeEach(() => {
  resetMetricsForTests()
  runtime.metrics = { enabled: true, token: '' }
})

afterAll(() => {
  db.cleanup()
})

describe('metrics registry', () => {
  it('renders the Prometheus text format with escaped labels', () => {
    incCounter('poe2_dash_history_cache_total', { result: 'ok' })
    incCounter('poe2_dash_history_cache_total', { result: 'ok' }, 2)
    incCounter('poe2_dash_history_cache_total', { result: 'we"ird\\\nvalue' })
    incCounter('poe2_dash_history_cache_total', { result: 'ok' }, -5)
    const collector = new MetricsCollector()
    collector.gauge('test_gauge', 'A gauge.', 1.23456)
    collector.gauge('test_gauge_nan', 'Skipped.', Number.NaN)
    expect(collector.render()).toBe([
      '# HELP poe2_dash_history_cache_total History requests answered from the in-memory cache (hit) or the database (miss).',
      '# TYPE poe2_dash_history_cache_total counter',
      'poe2_dash_history_cache_total{result="ok"} 3',
      'poe2_dash_history_cache_total{result="we\\"ird\\\\\\nvalue"} 1',
      '# HELP test_gauge A gauge.',
      '# TYPE test_gauge gauge',
      'test_gauge 1.235',
      ''
    ].join('\n'))
  })

  it('caps label combinations per metric', () => {
    for (let i = 0; i < MAX_SERIES_PER_METRIC + 50; i++) incCounter('poe2_dash_upstream_rejected_total', { host: `h${i}` })
    const text = new MetricsCollector().render()
    expect(text.split('\n').filter(line => line.startsWith('poe2_dash_upstream_rejected_total{'))).toHaveLength(MAX_SERIES_PER_METRIC)
    expect(renderFamilies([])).toBe('')
  })
})

describe('metrics token', () => {
  it('accepts only the configured bearer token', () => {
    expect(isMetricsRequestAuthorized(undefined, '')).toBe(true)
    expect(isMetricsRequestAuthorized('Bearer secret', 'secret')).toBe(true)
    expect(isMetricsRequestAuthorized('bearer  secret ', 'secret')).toBe(true)
    expect(isMetricsRequestAuthorized('Bearer secre', 'secret')).toBe(false)
    expect(isMetricsRequestAuthorized('Basic secret', 'secret')).toBe(false)
    expect(isMetricsRequestAuthorized(undefined, 'secret')).toBe(false)
  })
})

describe('GET /metrics', () => {
  it('returns 404 when disabled and 401 without the token', async () => {
    runtime.metrics.enabled = 'false'
    await expect(handler({})).rejects.toMatchObject({ statusCode: 404 })
    runtime.metrics = { enabled: 'true', token: 'tok' }
    const event: TestEvent = { requestHeaders: { authorization: 'Bearer nope' } }
    await expect(handler(event)).rejects.toMatchObject({ statusCode: 401 })
    expect(event.headers?.['WWW-Authenticate']).toBe('Bearer')
    const ok: TestEvent = { requestHeaders: { authorization: 'Bearer tok' } }
    expect(await handler(ok)).toContain('poe2_dash_info{')
    expect(ok.headers?.['Content-Type']).toBe('text/plain; version=0.0.4; charset=utf-8')
  })

  it('exposes snapshot, scheduler and process metrics', async () => {
    const t = Date.now() - 60_000
    await appendSnapshot({ t: t - 3_600_000, league: 'Rise', type: 'Currency', rates: { divine: 1 } })
    await appendSnapshot({ t, league: 'Rise', type: 'Currency', rates: { divine: 1 } })
    await recordSchedulerRun({
      task: 'snapshot:exchange',
      startedAt: t,
      finishedAt: t + 2500,
      details: { results: [{ league: 'Rise', type: 'Currency', ok: true }, { league: 'Rise', type: 'Runes', ok: false, error: 'https://secret.example/x?token=1' }] }
    })
    await enqueueSchedulerRetry({ task: 'snapshot:exchange', league: 'Rise', queryKey: 'Runes', error: new Error('boom'), errorMessage: 'boom', now: t, expiresAt: t + 3_600_000 })
    incCounter('poe2_dash_upstream_requests_total', { host: 'poe.ninja', priority: 'scheduler', result: '2xx' })

    const text = await handler({})
    expect(text).toContain('poe2_dash_info{version="1.2.3",provider="poe.ninja",database="sqlite"} 1')
    expect(text).toContain('poe2_dash_snapshots{league="Rise",type="Currency"} 2')
    expect(text).toMatch(/^poe2_dash_snapshot_latest_timestamp_seconds\{league="Rise",type="Currency"\} \d+$/m)
    expect(text).toContain('poe2_dash_scheduler_last_run_duration_seconds{task="snapshot:exchange"} 2.5')
    expect(text).toContain('poe2_dash_scheduler_last_run_status{task="snapshot:exchange",status="partial"} 1')
    expect(text).toContain('poe2_dash_scheduler_query_success{task="snapshot:exchange",league="Rise",query="Runes"} 0')
    expect(text).toContain('poe2_dash_scheduler_retry_queue_entries{task="snapshot:exchange"} 1')
    expect(text).toContain('poe2_dash_upstream_requests_total{host="poe.ninja",priority="scheduler",result="2xx"} 1')
    expect(text).toContain('poe2_dash_alerts_active 0')
    expect(text).toContain('poe2_dash_metrics_collect_errors 0')
    expect(text).not.toContain('secret.example')
  })
})
