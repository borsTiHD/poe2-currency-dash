import type { CurrencyPoint } from '~~/shared/types/poe'

export const CHART_INTERVALS = ['1h', '2h', '4h', '6h', '12h', '1d', '1w'] as const
export type ChartInterval = typeof CHART_INTERVALS[number]
export type ChartIntervalSetting = 'auto' | ChartInterval

export const CHART_INTERVAL_MINUTES: Record<ChartInterval, number> = {
  '1h': 60,
  '2h': 120,
  '4h': 240,
  '6h': 360,
  '12h': 720,
  '1d': 1440,
  '1w': 10080
}

export const HISTORY_BASE_RESOLUTION_MINUTES = 60
export const MAX_INTERVAL_BUCKETS = 600
export const PARTIAL_COVERAGE_THRESHOLD = 0.6
export const MOVING_AVERAGE_PERIOD = 10

const AUTO_TARGET_BUCKETS = { candles: 50, line: 150 } as const
const HOUR_MS = 60 * 60 * 1000

export function isChartIntervalSetting(value: unknown): value is ChartIntervalSetting {
  return value === 'auto' || (CHART_INTERVALS as readonly unknown[]).includes(value)
}

export function intervalMs(interval: ChartInterval): number {
  return CHART_INTERVAL_MINUTES[interval] * 60 * 1000
}

export function bucketStart(t: number, interval: ChartInterval): number {
  const d = new Date(t)
  if (interval === '1d' || interval === '1w') {
    d.setHours(0, 0, 0, 0)
    if (interval === '1w') d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    return d.getTime()
  }
  const hours = CHART_INTERVAL_MINUTES[interval] / 60
  d.setHours(Math.floor(d.getHours() / hours) * hours, 0, 0, 0)
  return d.getTime()
}

export function nextBucketStart(start: number, interval: ChartInterval): number {
  const d = new Date(start)
  if (interval === '1d') d.setDate(d.getDate() + 1)
  else if (interval === '1w') d.setDate(d.getDate() + 7)
  else d.setHours(d.getHours() + CHART_INTERVAL_MINUTES[interval] / 60)
  const next = d.getTime()
  return next > start ? bucketStart(next, interval) : start + intervalMs(interval)
}

export function bucketGrid(start: number, end: number, interval: ChartInterval): number[] {
  const out: number[] = []
  let t = bucketStart(start, interval)
  while (t <= end && out.length <= MAX_INTERVAL_BUCKETS * 2) {
    out.push(t)
    t = nextBucketStart(t, interval)
  }
  return out
}

export interface TimeWindow {
  min: number
  max: number
}

export interface ChartBucket {
  start: number
  end: number
  center: number
}

/** Buckets of the shown window with the points of every series by bucket start. */
export interface ChartTimeline {
  interval: ChartInterval
  buckets: ChartBucket[]
  pointMaps: Array<Map<number, CurrencyPoint>>
}

/** Intervals of a chart window; points are drawn at `center`. */
export function chartBuckets(window: TimeWindow | null | undefined, interval: ChartInterval | null | undefined): ChartBucket[] {
  if (!window || !interval) return []
  return bucketGrid(window.min, window.max - 1, interval).map((start) => {
    const end = nextBucketStart(start, interval)
    return { start, end, center: start + (end - start) / 2 }
  })
}

export function availableIntervals(snapshotIntervalMinutes: number | undefined): ChartInterval[] {
  const min = Math.max(HISTORY_BASE_RESOLUTION_MINUTES, snapshotIntervalMinutes ?? 0)
  const list = CHART_INTERVALS.filter(i => CHART_INTERVAL_MINUTES[i] >= min)
  return list.length ? list : ['1w']
}

export function isIntervalUsable(spanMs: number, interval: ChartInterval): boolean {
  if (!Number.isFinite(spanMs) || spanMs <= 0) return true
  return spanMs / intervalMs(interval) <= MAX_INTERVAL_BUCKETS
}

export function pickAutoInterval(
  spanMs: number,
  kind: 'candles' | 'line',
  options: readonly ChartInterval[] = CHART_INTERVALS
): ChartInterval {
  const fallback = options[0] ?? '1h'
  if (!Number.isFinite(spanMs) || spanMs <= 0) return fallback
  const target = AUTO_TARGET_BUCKETS[kind]
  let best = fallback
  let bestScore = Number.POSITIVE_INFINITY
  for (const interval of options) {
    const count = spanMs / intervalMs(interval)
    if (count > MAX_INTERVAL_BUCKETS) continue
    const score = Math.abs(Math.log(Math.max(count, 0.5) / target))
    if (score < bestScore) {
      best = interval
      bestScore = score
    }
  }
  return best
}

export function resolveInterval(
  setting: ChartIntervalSetting,
  spanMs: number,
  kind: 'candles' | 'line',
  options: readonly ChartInterval[]
): ChartInterval {
  if (setting !== 'auto' && options.includes(setting) && isIntervalUsable(spanMs, setting)) return setting
  return pickAutoInterval(spanMs, kind, options)
}

export interface IntervalPoint extends CurrencyPoint {
  o: number
  h: number
  l: number
  n: number
  end: number
}

export function aggregateToInterval(points: readonly CurrencyPoint[], interval: ChartInterval): IntervalPoint[] {
  const sorted = points
    .filter(p => Number.isFinite(p.t) && Number.isFinite(p.v) && p.v > 0)
    .sort((a, b) => a.t - b.t)
  const out: IntervalPoint[] = []
  let current: IntervalPoint | null = null

  for (const p of sorted) {
    const start = bucketStart(p.t, interval)
    const open = p.o ?? p.v
    const high = Math.max(p.h ?? p.v, open, p.v)
    const low = Math.min(p.l ?? p.v, open, p.v)
    const count = p.n ?? 1
    if (!current || current.t !== start) {
      current = { t: start, end: nextBucketStart(start, interval), o: open, h: high, l: low, v: p.v, n: count, ...(p.g ? { g: p.g } : {}) }
      out.push(current)
      continue
    }
    current.h = Math.max(current.h, high)
    current.l = Math.min(current.l, low)
    current.v = p.v
    current.n += count
    if (p.g) current.g = (current.g ?? 0) + p.g
  }

  return out
}

export function averageToInterval(points: readonly CurrencyPoint[], interval: ChartInterval): CurrencyPoint[] {
  const sums = new Map<number, { sum: number, count: number }>()
  for (const p of points) {
    if (!Number.isFinite(p.t) || !Number.isFinite(p.v) || p.v < 0) continue
    const start = bucketStart(p.t, interval)
    const entry = sums.get(start) ?? { sum: 0, count: 0 }
    entry.sum += p.v
    entry.count += 1
    sums.set(start, entry)
  }
  return [...sums.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([t, { sum, count }]) => ({ t, v: sum / count }))
}

export interface BucketCoverage {
  forming: boolean
  partial: boolean
  snapshots: number
  expected: number
}

export function bucketCoverage(
  point: Pick<IntervalPoint, 't' | 'end' | 'n'>,
  snapshotIntervalMinutes: number,
  options: { now: number, dataStart?: number }
): BucketCoverage {
  const stepMs = Math.max(1, snapshotIntervalMinutes) * 60 * 1000
  const from = Math.max(point.t, options.dataStart ?? point.t)
  const to = Math.min(point.end, options.now)
  const forming = point.end > options.now
  const expected = Math.max(1, Math.round((to - from) / stepMs))
  const partial = !forming && point.end - point.t > stepMs && point.n / expected < PARTIAL_COVERAGE_THRESHOLD
  return { forming, partial, snapshots: point.n, expected }
}

export function movingAverage(
  points: ReadonlyArray<{ t: number, v: number }>,
  period = MOVING_AVERAGE_PERIOD
): Array<{ t: number, v: number }> {
  const out: Array<{ t: number, v: number }> = []
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    sum += points[i]!.v
    if (i >= period) sum -= points[i - period]!.v
    if (i >= period - 1) out.push({ t: points[i]!.t, v: sum / period })
  }
  return out
}

const TICK_STEPS_HOURS = [1, 2, 3, 6, 12, 24, 48, 72, 168, 336, 720]

export function timeTicks(min: number, max: number, maxTicks = 7): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return []
  const span = max - min
  const stepHours = TICK_STEPS_HOURS.find(h => span / (h * HOUR_MS) <= maxTicks) ?? 720
  const ticks: number[] = []
  const d = new Date(min)
  if (stepHours < 24) {
    d.setMinutes(0, 0, 0)
    if (d.getTime() < min) d.setHours(d.getHours() + 1)
    while (d.getHours() % stepHours !== 0) d.setHours(d.getHours() + 1)
    while (d.getTime() <= max && ticks.length < 100) {
      ticks.push(d.getTime())
      d.setHours(d.getHours() + stepHours)
    }
    return ticks
  }
  const stepDays = stepHours / 24
  d.setHours(0, 0, 0, 0)
  if (d.getTime() < min) d.setDate(d.getDate() + 1)
  if (stepDays === 7 || stepDays === 14) {
    while (d.getDay() !== 1) d.setDate(d.getDate() + 1)
  }
  while (d.getTime() <= max && ticks.length < 100) {
    ticks.push(d.getTime())
    d.setDate(d.getDate() + stepDays)
  }
  return ticks
}

export function tickStepIsSubDay(min: number, max: number, maxTicks = 7): boolean {
  const span = max - min
  const stepHours = TICK_STEPS_HOURS.find(h => span / (h * HOUR_MS) <= maxTicks) ?? 720
  return stepHours < 24
}

export function formatBucketRange(start: number, end: number, interval: ChartInterval | null, locale: string): string {
  const startDate = new Date(start)
  if (!interval) return startDate.toLocaleString(locale, { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  if (interval === '1d') return startDate.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: '2-digit' })
  const last = new Date(end - 1)
  if (interval === '1w') {
    const opts: Intl.DateTimeFormatOptions = { month: 'short', day: '2-digit' }
    return `${startDate.toLocaleDateString(locale, opts)} – ${last.toLocaleDateString(locale, opts)}`
  }
  const day = startDate.toLocaleDateString(locale, { month: 'short', day: '2-digit' })
  const time: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
  return `${day}, ${startDate.toLocaleTimeString(locale, time)} – ${new Date(end).toLocaleTimeString(locale, time)}`
}

export function formatTimeTick(value: number, subDay: boolean, locale: string): string {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  if (subDay && (d.getHours() !== 0 || d.getMinutes() !== 0)) {
    return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  }
  return d.toLocaleDateString(locale, { month: 'short', day: '2-digit' })
}

export const CHART_Y_AXIS_WIDTH = 68
