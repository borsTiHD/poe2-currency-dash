export type MetricType = 'counter' | 'gauge'
export type MetricLabels = Record<string, string>

interface MetricFamily {
  name: string
  help: string
  type: MetricType
  series: Map<string, { labels: MetricLabels, value: number }>
}

/** Upper bound of label combinations per metric, so unexpected label values cannot grow memory or scrape size. */
export const MAX_SERIES_PER_METRIC = 200
const MAX_LABEL_LENGTH = 100

const COUNTERS = {
  poe2_dash_upstream_requests_total: 'Exchange provider requests by host, priority and result.',
  poe2_dash_upstream_rate_limited_total: 'HTTP 429 responses from an exchange provider host.',
  poe2_dash_upstream_rejected_total: 'User-triggered provider requests rejected because no slot was free in time.',
  poe2_dash_upstream_wait_seconds_sum: 'Total time requests waited in the per-host provider queue.',
  poe2_dash_upstream_wait_seconds_count: 'Number of provider queue waits.',
  poe2_dash_trade_requests_total: 'GGG Trade API requests by kind and result.',
  poe2_dash_trade_searches_total: 'Free item searches by result.',
  poe2_dash_alert_deliveries_total: 'Alert notifications per channel type and result.',
  poe2_dash_history_cache_total: 'History requests answered from the in-memory cache (hit) or the database (miss).',
  poe2_dash_exchange_requests_total: 'Exchange requests (/api/exchange, without tracked items), cached or not.',
  poe2_dash_exchange_upstream_fetches_total: 'Exchange responses that had to be fetched from the provider (cache miss or revalidation).'
} as const

export type CounterName = keyof typeof COUNTERS

const counters = new Map<CounterName, MetricFamily>()

function labelKey(labels: MetricLabels): string {
  return Object.keys(labels).sort().map(key => `${key}=${labels[key]}`).join(',')
}

function sanitizeLabels(labels: MetricLabels): MetricLabels {
  const out: MetricLabels = {}
  for (const [key, value] of Object.entries(labels)) out[key] = String(value).slice(0, MAX_LABEL_LENGTH)
  return out
}

function addToFamily(family: MetricFamily, labels: MetricLabels, value: number, mode: 'add' | 'set') {
  const clean = sanitizeLabels(labels)
  const key = labelKey(clean)
  const existing = family.series.get(key)
  if (existing) {
    existing.value = mode === 'add' ? existing.value + value : value
    return
  }
  if (family.series.size >= MAX_SERIES_PER_METRIC) return
  family.series.set(key, { labels: clean, value })
}

export function incCounter(name: CounterName, labels: MetricLabels = {}, by = 1): void {
  if (!Number.isFinite(by) || by < 0) return
  let family = counters.get(name)
  if (!family) {
    family = { name, help: COUNTERS[name], type: 'counter', series: new Map() }
    counters.set(name, family)
  }
  addToFamily(family, labels, by, 'add')
}

/** Sum of a counter over all series whose labels match `filter`. */
export function readCounterTotal(name: CounterName, filter: MetricLabels = {}): number {
  const family = counters.get(name)
  if (!family) return 0
  let total = 0
  for (const { labels, value } of family.series.values()) {
    if (Object.entries(filter).every(([key, expected]) => labels[key] === String(expected))) total += value
  }
  return total
}

export function resetMetricsForTests(): void {
  counters.clear()
}

/** Collects gauges for one scrape. */
export class MetricsCollector {
  private readonly families = new Map<string, MetricFamily>()

  gauge(name: string, help: string, value: number, labels: MetricLabels = {}): void {
    if (!Number.isFinite(value)) return
    let family = this.families.get(name)
    if (!family) {
      family = { name, help, type: 'gauge', series: new Map() }
      this.families.set(name, family)
    }
    addToFamily(family, labels, value, 'set')
  }

  render(): string {
    return renderFamilies([...counters.values(), ...this.families.values()])
  }
}

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"')
}

function formatValue(value: number): string {
  if (Number.isInteger(value)) return String(value)
  return String(Math.round(value * 1000) / 1000)
}

/** Prometheus text exposition format 0.0.4. */
export function renderFamilies(families: MetricFamily[]): string {
  const lines: string[] = []
  for (const family of families) {
    if (!family.series.size) continue
    lines.push(`# HELP ${family.name} ${family.help}`)
    lines.push(`# TYPE ${family.name} ${family.type}`)
    for (const { labels, value } of family.series.values()) {
      const entries = Object.entries(labels)
      const labelText = entries.length ? `{${entries.map(([key, val]) => `${key}="${escapeLabelValue(val)}"`).join(',')}}` : ''
      lines.push(`${family.name}${labelText} ${formatValue(value)}`)
    }
  }
  return lines.length ? `${lines.join('\n')}\n` : ''
}
