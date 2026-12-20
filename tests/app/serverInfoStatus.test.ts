import { describe, expect, it } from 'vitest'
import type { AlertRule, AlertRuleState, AlertsInfo, RateLimitStatusResponse, SchedulerRunDiagnostic, ServerInfoResponse } from '~~/shared/types/poe'
import {
  alertsHealth,
  databaseHealth,
  parseServerInfoTab,
  rateLimitHealth,
  scheduleState,
  schedulerHealth,
  schedulerRunHealth,
  summarizeAlerts,
  visibleServerInfoTabs,
  worstHealth
} from '~/utils/serverInfoStatus'

function run(overrides: Partial<SchedulerRunDiagnostic> = {}): SchedulerRunDiagnostic {
  return { task: 'snapshot:exchange', startedAt: 0, finishedAt: 1, durationMs: 1, status: 'success', results: [], ...overrides }
}

function rateLimits(overrides: { hosts?: Partial<RateLimitStatusResponse['upstream']['hosts'][number]>[], tradeCooldownUntil?: number | null, ruleUsed?: number } = {}): RateLimitStatusResponse {
  const host = {
    host: 'poe.ninja',
    role: 'provider' as const,
    status: 'free' as const,
    minIntervalMs: 5000,
    lastRequestAt: null,
    cooldownUntil: null,
    lastRateLimitedAt: null,
    queued: { scheduler: 0, interactive: 0 },
    interactive: { used: 0, limit: 8, windowMs: 300_000, maxWaitMs: 30_000, nextSlotAt: null },
    totals: { requests: 0, rateLimited: 0, rejected: 0, averageWaitMs: null }
  }
  return {
    generatedAt: 1000,
    startedAt: 0,
    upstream: { interactiveLimit: 8, interactiveWindowMs: 300_000, hosts: (overrides.hosts ?? [{}]).map(entry => ({ ...host, ...entry })) },
    trade: {
      enabled: true,
      cooldownUntil: overrides.tradeCooldownUntil ?? null,
      lastRequestAt: null,
      spacingMs: 750,
      rules: [{ kind: 'search', maxHits: 5, periodMs: 10_000, used: overrides.ruleUsed ?? 0, fromServer: true }],
      totals: { requests: 0, rateLimited: 0 },
      search: { enabled: true, running: 0, maxConcurrent: 2, startedLastMinute: 0, maxPerMinute: 5, cooldownSeconds: 10 }
    },
    caches: { history: { hits: 0, misses: 0, entries: 0, points: 0 }, exchange: { requests: 0, upstreamFetches: 0 } },
    activity: { bucketMs: 60_000, buckets: [] }
  }
}

describe('server info status', () => {
  it('parses the tab from the URL and falls back to the overview', () => {
    expect(parseServerInfoTab('rate-limits')).toBe('rate-limits')
    expect(parseServerInfoTab('bogus')).toBe('overview')
    expect(parseServerInfoTab(['scheduler'])).toBe('overview')
  })

  it('hides tracked items and alerts when the feature is off', () => {
    const alerts = { enabled: false, configPath: '', channels: [], rules: [] }
    expect(visibleServerInfoTabs({ tradeEnabled: false, alerts })).toEqual(['overview', 'scheduler', 'rate-limits', 'data'])
    expect(visibleServerInfoTabs({ tradeEnabled: true, alerts: { ...alerts, enabled: true } })).toContain('alerts')
  })

  it('rates scheduler runs and picks the worst health', () => {
    expect(schedulerRunHealth(null)).toBe('idle')
    expect(schedulerRunHealth(null, 1)).toBe('warning')
    expect(schedulerRunHealth(run())).toBe('ok')
    expect(schedulerRunHealth(run({ status: 'skipped' }))).toBe('ok')
    expect(schedulerRunHealth(run(), 2)).toBe('warning')
    expect(schedulerRunHealth(run({ status: 'partial' }))).toBe('warning')
    expect(schedulerRunHealth(run({ rateLimited: true }))).toBe('warning')
    expect(schedulerRunHealth(run({ status: 'error' }))).toBe('error')
    expect(worstHealth('idle', 'ok', 'warning')).toBe('warning')
    expect(worstHealth()).toBe('idle')
  })

  it('treats running cooldowns as errors and full budgets as warnings', () => {
    expect(rateLimitHealth(null)).toBe('idle')
    expect(rateLimitHealth(rateLimits())).toBe('ok')
    expect(rateLimitHealth(rateLimits({ hosts: [{ interactive: { used: 8, limit: 8, windowMs: 300_000, maxWaitMs: 30_000, nextSlotAt: 2000 } }] }))).toBe('warning')
    expect(rateLimitHealth(rateLimits({ ruleUsed: 5 }))).toBe('warning')
    expect(rateLimitHealth(rateLimits({ tradeCooldownUntil: 5000 }), 1000)).toBe('error')
    expect(rateLimitHealth(rateLimits({ tradeCooldownUntil: 5000 }), 6000)).toBe('ok')
    expect(rateLimitHealth(rateLimits({ hosts: [{ cooldownUntil: 3000 }] }), 2000)).toBe('error')
  })

  it('rates the database by its size rating', () => {
    const size: NonNullable<ServerInfoResponse['databaseSize']> = { totalBytes: 10 * 1024 ** 2, walBytes: 0, freeBytes: 0, tables: [], snapshotCount: 10, projectedBytes: null, retentionDays: 125 }
    expect(databaseHealth(null, size)).toBe('idle')
    expect(databaseHealth('sqlite', size)).toBe('ok')
    expect(databaseHealth('sqlite', { ...size, totalBytes: 50 * 1024 ** 4 })).toBe('error')
  })

  it('includes the GGG exchange run in the scheduler health', () => {
    const info = {
      tradeEnabled: false,
      diagnostics: { exchange: run(), trade: null, retryQueue: { exchange: [], trade: [] }, timeline: { exchange: [], trade: [] } },
      gggExchange: { enabled: true, lastRun: run({ status: 'error' }) }
    } as unknown as ServerInfoResponse
    expect(schedulerHealth(info)).toBe('error')
    expect(schedulerHealth({ ...info, gggExchange: { ...info.gggExchange!, enabled: false } })).toBe('ok')
    expect(schedulerHealth({ ...info, gggExchange: null })).toBe('ok')
  })

  it('only counts failed alert deliveries as a problem', () => {
    const state: AlertRuleState = { league: 'Rise', active: true, lastValue: 1, lastCheckedAt: 1, lastTriggeredAt: 1, lastDeliveredAt: 1, lastError: null }
    const rule: AlertRule = { id: 'r', type: 'Currency', itemId: 'divine', targetId: 'exalted', condition: 'above', value: 1, cooldownMinutes: 60, channels: ['c'] }
    const alerts: AlertsInfo = { enabled: true, configPath: '', channels: [], rules: [{ ...rule, states: [state] }] }
    expect(alertsHealth(alerts)).toBe('ok')
    expect(summarizeAlerts(alerts)).toEqual({ rules: 1, active: 1, deliveryErrors: 0 })
    expect(alertsHealth({ ...alerts, rules: [{ ...rule, states: [{ ...state, lastError: 'timeout' }] }] })).toBe('error')
    expect(alertsHealth({ ...alerts, enabled: false })).toBe('idle')
  })

  it('rolls the next run forward and flags a run that just started', () => {
    const minute = 60_000
    expect(scheduleState(null, 60, 0)).toBeNull()
    expect(scheduleState(10 * minute, 60, null)).toEqual({ at: 10 * minute, running: false })
    expect(scheduleState(10 * minute, 60, 5 * minute)).toEqual({ at: 10 * minute, running: false })
    expect(scheduleState(10 * minute, 60, 10 * minute + 10_000)).toEqual({ at: 70 * minute, running: true })
    expect(scheduleState(10 * minute, 60, 12 * minute)).toEqual({ at: 70 * minute, running: false })
  })
})
