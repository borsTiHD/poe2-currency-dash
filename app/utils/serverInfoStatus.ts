import type { DatabaseDialectName, RateLimitStatusResponse, SchedulerRunDiagnostic, SchedulerTimelineBucket, ServerInfoResponse } from '~~/shared/types/poe'
import { rateDatabaseSize } from '~~/shared/utils/databaseSizeRating'
import { nextOccurrence } from '~/utils/countdown'

export const SERVER_INFO_TABS = ['overview', 'scheduler', 'rate-limits', 'data', 'tracked', 'alerts'] as const
export type ServerInfoTab = typeof SERVER_INFO_TABS[number]
export const DEFAULT_SERVER_INFO_TAB: ServerInfoTab = 'overview'

/** A scheduler run counts as running this long after its planned start. */
export const RUN_GRACE_MS = 30_000

/** `idle` = nothing to judge yet (no run, feature off, no data). */
export type ServerHealth = 'ok' | 'warning' | 'error' | 'idle'

const HEALTH_RANK: Record<ServerHealth, number> = { idle: 0, ok: 1, warning: 2, error: 3 }

export function worstHealth(...values: ServerHealth[]): ServerHealth {
  return values.reduce<ServerHealth>((worst, value) => HEALTH_RANK[value] > HEALTH_RANK[worst] ? value : worst, 'idle')
}

export function parseServerInfoTab(value: unknown): ServerInfoTab {
  return typeof value === 'string' && (SERVER_INFO_TABS as readonly string[]).includes(value)
    ? value as ServerInfoTab
    : DEFAULT_SERVER_INFO_TAB
}

/** Tabs shown for this server: tracked items only with the trade integration, alerts only when enabled. */
export function visibleServerInfoTabs(info: Pick<ServerInfoResponse, 'tradeEnabled' | 'alerts'> | null | undefined): ServerInfoTab[] {
  return SERVER_INFO_TABS.filter((tab) => {
    if (tab === 'tracked') return info?.tradeEnabled ?? false
    if (tab === 'alerts') return info?.alerts.enabled ?? false
    return true
  })
}

export function schedulerRunHealth(run: SchedulerRunDiagnostic | null | undefined, retryCount = 0): ServerHealth {
  if (!run) return retryCount > 0 ? 'warning' : 'idle'
  if (run.status === 'error') return 'error'
  if (run.status === 'partial' || run.rateLimited || retryCount > 0) return 'warning'
  return 'ok'
}

export function schedulerHealth(info: ServerInfoResponse): ServerHealth {
  const { diagnostics } = info
  return worstHealth(
    schedulerRunHealth(diagnostics.exchange, diagnostics.retryQueue.exchange.length),
    info.tradeEnabled ? schedulerRunHealth(diagnostics.trade, diagnostics.retryQueue.trade.length) : 'idle',
    info.gggExchange?.enabled ? schedulerRunHealth(info.gggExchange.lastRun) : 'idle'
  )
}

/**
 * `error` while a provider or GGG Trade blocks us (cooldown still running at `now`),
 * `warning` while the visitor budget or a GGG rule is used up.
 */
export function rateLimitHealth(status: RateLimitStatusResponse | null | undefined, now: number = status?.generatedAt ?? 0): ServerHealth {
  if (!status) return 'idle'
  const active = (until: number | null) => until !== null && until > now
  if (status.upstream.hosts.some(host => active(host.cooldownUntil)) || (status.trade.enabled && active(status.trade.cooldownUntil))) return 'error'
  const hostBusy = status.upstream.hosts.some(host => host.interactive.limit > 0 && host.interactive.used >= host.interactive.limit)
  const tradeFull = status.trade.enabled && status.trade.rules.some(rule => rule.used >= rule.maxHits)
  return hostBusy || tradeFull ? 'warning' : 'ok'
}

export function databaseHealth(dialect: DatabaseDialectName | null, size: ServerInfoResponse['databaseSize']): ServerHealth {
  if (!dialect || !size) return 'idle'
  const rating = rateDatabaseSize(dialect, size)
  if (rating.level === 'high') return 'error'
  if (rating.level === 'moderate' || rating.projectedLevel === 'high' || rating.walHint || rating.vacuumHint) return 'warning'
  return 'ok'
}

export interface AlertsSummary {
  rules: number
  active: number
  deliveryErrors: number
}

export function summarizeAlerts(alerts: ServerInfoResponse['alerts']): AlertsSummary {
  const states = alerts.rules.flatMap(rule => rule.states)
  return {
    rules: alerts.rules.length,
    active: states.filter(state => state.active).length,
    deliveryErrors: states.filter(state => state.lastError).length
  }
}

/** Triggered alerts are information, not a problem; only failed deliveries are. */
export function alertsHealth(alerts: ServerInfoResponse['alerts']): ServerHealth {
  if (!alerts.enabled || !alerts.rules.length) return 'idle'
  return summarizeAlerts(alerts).deliveryErrors > 0 ? 'error' : 'ok'
}

export const HEALTH_COLORS: Record<ServerHealth, 'success' | 'warning' | 'error' | 'neutral'> = {
  ok: 'success',
  warning: 'warning',
  error: 'error',
  idle: 'neutral'
}

export const HEALTH_ICONS: Record<ServerHealth, string> = {
  ok: 'i-lucide-circle-check',
  warning: 'i-lucide-triangle-alert',
  error: 'i-lucide-octagon-x',
  idle: 'i-lucide-circle-dashed'
}

/** One scheduler timeline row, prepared once per data change (labels, sort order, copy header). */
export interface TimelineRowView {
  key: string
  label: string
  league: string
  lastSuccessAt?: number
  lastSuccessLabel: string
  uptime: string
  buckets: SchedulerTimelineBucket[]
  copyHeader: string[]
}

/** `850 ms`, `4.2 s`, `2 min 5 s`; `—` for missing or invalid values. */
export function formatRunDuration(ms?: number): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)} s`
  const minutes = Math.floor(seconds / 60)
  const remaining = Math.round(seconds % 60)
  return `${minutes} min ${remaining} s`
}

export interface ScheduleState {
  /** Next planned run (rolled forward by whole intervals once `nextRunAt` has passed). */
  at: number
  /** A planned run started less than RUN_GRACE_MS ago. */
  running: boolean
}

/** Countdown state of a fixed-interval scheduler; `null` without a planned run. */
export function scheduleState(nextRunAt: number | null, intervalMinutes: number, now: number | null): ScheduleState | null {
  if (nextRunAt === null) return null
  if (now === null) return { at: nextRunAt, running: false }
  const intervalMs = intervalMinutes * 60_000
  const at = nextOccurrence(nextRunAt, intervalMs, now)
  const previous = at - intervalMs
  return { at, running: previous >= nextRunAt && now - previous < RUN_GRACE_MS }
}
