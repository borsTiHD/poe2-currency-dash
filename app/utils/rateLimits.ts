import type { RateLimitActivityBucket, UpstreamHostStatus } from '~~/shared/types/poe'

export const RATE_LIMIT_REFRESH_MS = 10_000

export const ACTIVITY_REQUEST_KINDS = ['scheduler', 'interactive', 'trade', 'ggg'] as const
export type ActivityRequestKind = typeof ACTIVITY_REQUEST_KINDS[number]

export const ACTIVITY_COLORS: Record<ActivityRequestKind, { light: string, dark: string }> = {
  scheduler: { light: '#257de0', dark: '#338ced' },
  interactive: { light: '#f47230', dark: '#e76624' },
  trade: { light: '#00b894', dark: '#00a888' },
  ggg: { light: '#f2a600', dark: '#d28e05' }
}

/** Remaining time of a server timestamp, corrected for the time since the response was received. */
export function remainingMs(until: number | null, generatedAt: number, receivedAt: number, now: number): number {
  if (until === null) return 0
  return Math.max(0, until - generatedAt - (now - receivedAt))
}

/** Compact period label for limiter windows: `10 s`, `5 min`, `1 h`. */
export function formatPeriod(ms: number): string {
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`
  if (ms < 3_600_000) return `${Math.round(ms / 60_000 * 10) / 10} min`
  return `${Math.round(ms / 3_600_000 * 10) / 10} h`
}

export function usageShare(used: number, limit: number): number {
  if (limit <= 0) return 1
  return Math.min(1, Math.max(0, used / limit))
}

export function usageColor(used: number, limit: number): 'success' | 'warning' | 'error' {
  const share = usageShare(used, limit)
  if (share >= 1) return 'error'
  if (share >= 0.75) return 'warning'
  return 'success'
}

export function hostStatusColor(status: UpstreamHostStatus): 'success' | 'warning' | 'error' {
  if (status === 'blocked') return 'error'
  if (status === 'busy') return 'warning'
  return 'success'
}

/** Hit rate in percent, `null` without requests. */
export function hitRate(hits: number, total: number): number | null {
  if (total <= 0) return null
  return Math.round(Math.max(0, Math.min(hits, total)) / total * 100)
}

export interface ActivityTotals {
  scheduler: number
  interactive: number
  trade: number
  ggg: number
  rejected: number
  rateLimited: number
  peak: number
}

export function summarizeActivity(buckets: RateLimitActivityBucket[]): ActivityTotals {
  const totals: ActivityTotals = { scheduler: 0, interactive: 0, trade: 0, ggg: 0, rejected: 0, rateLimited: 0, peak: 0 }
  for (const bucket of buckets) {
    totals.scheduler += bucket.scheduler
    totals.interactive += bucket.interactive
    totals.trade += bucket.trade
    totals.ggg += bucket.ggg
    totals.rejected += bucket.rejected
    totals.rateLimited += bucket.rateLimited
    totals.peak = Math.max(totals.peak, bucket.scheduler + bucket.interactive + bucket.trade + bucket.ggg)
  }
  return totals
}
