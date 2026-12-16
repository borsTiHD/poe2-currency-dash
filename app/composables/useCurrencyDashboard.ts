import type { CurrencySeries, ExchangeType } from '~~/shared/types/poe'
import { DEFAULT_CURRENCY_IDS, DEFAULT_TARGET_ID, EXCHANGE_TYPES, EXTREME_VALUE_IDS } from '~~/shared/types/constants'
import { buildSeriesWithTargetSparkline, filterHistory, formatRate, resolveLines, seriesForRange, toTarget, type ResolvedLine } from '~/utils/rates'
import { useExchange, useHistory, useLeagues } from '~/composables/usePoeApi'
import { useDashboardSettings, type RangeMode } from '~/composables/useDashboardSettings'

export function useCurrencyDashboard() {
  const {
    league,
    type,
    targetId,
    selectedIds,
    range,
    logScale,
    showExtreme,
    invertRate,
    settingsLoaded
  } = useDashboardSettings()

  const leaguesQuery = useLeagues()
  const exchangeQuery = useExchange(league, type)

  const currentLeague = computed(() => {
    const leagues = leaguesQuery.data.value ?? []
    const current = leagues.filter(l => l.isCurrent)
    return current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0]
  })

  // Preselect the current league (poe2scout `IsCurrent`) once leagues are loaded;
  // a saved league is kept as long as the provider still serves it.
  // Wait for localStorage restore on client so we don't override a saved league.
  watchEffect(() => {
    if (import.meta.client && !settingsLoaded.value) return
    const leagues = leaguesQuery.data.value
    if (!leagues?.length) return
    if (league.value && leagues.some(l => l.name === league.value)) return
    const preferred = currentLeague.value
      ?? leagues.find(l => l.name.toLowerCase() === 'standard')
      ?? leagues[0]
    league.value = preferred?.name ?? ''
  })

  const exchangeData = computed(() => exchangeQuery.data.value)
  const provider = computed(() => exchangeData.value?.provider ?? null)
  const sparklineWindowHours = computed(() => exchangeData.value?.sparklineWindowHours ?? 168)
  const lines = computed<ResolvedLine[]>(() => exchangeData.value ? resolveLines(exchangeData.value) : [])

  const lineById = computed(() => {
    const map = new Map<string, ResolvedLine>()
    for (const l of lines.value) map.set(l.id, l)
    return map
  })

  const targetLine = computed(() => lineById.value.get(targetId.value))

  // When data/type changes, make sure target exists; fallback to divine -> first.
  watchEffect(() => {
    const list = lines.value
    if (!list.length) return
    if (lineById.value.has(targetId.value)) return
    const fallback = list.find(l => l.id === DEFAULT_TARGET_ID) ?? list.find(l => l.id === 'exalted') ?? list[0]
    if (fallback) targetId.value = fallback.id
  })

  const availableIdSet = computed(() => new Set(lines.value.map(l => l.id)))
  const selectedExistingIds = computed(() => selectedIds.value.filter(id => availableIdSet.value.has(id)))

  const currencyOptions = computed(() =>
    lines.value.map(l => ({
      label: l.name,
      value: l.id,
      avatar: l.image ? { src: l.image, alt: l.name } : undefined,
      description: l.category
    }))
  )

  const targetOptions = computed(() =>
    lines.value
      .filter(l => showExtreme.value || !EXTREME_VALUE_IDS.has(l.id))
      .map(l => ({ label: l.name, value: l.id, avatar: l.image ? { src: l.image, alt: l.name } : undefined }))
  )

  const leagueOptions = computed(() =>
    (leaguesQuery.data.value ?? []).map(l => ({
      label: l.isCurrent ? `${l.name} (current)` : l.name,
      value: l.name
    }))
  )

  const typeOptions = EXCHANGE_TYPES.map(t => ({ label: formatTypeLabel(t), value: t }))

  const usesSnapshots = computed(() => range.value !== '7d')
  const wantsHistory = usesSnapshots

  const historyIds = computed(() => {
    const ids = new Set<string>(selectedExistingIds.value)
    if (targetId.value) ids.add(targetId.value)
    for (const id of ['divine', 'exalted', 'chaos']) {
      if (availableIdSet.value.has(id)) ids.add(id)
    }
    return Array.from(ids)
  })

  const historyQuery = useHistory({
    league,
    type,
    target: targetId,
    ids: historyIds,
    // Always fetch (when league/target known) so snapshot availability/ranges are visible.
    enabled: computed(() => Boolean(league.value) && Boolean(targetId.value))
  })

  const rangeOptions = computed(() => {
    const snapCount = historyQuery.data.value?.snapshotCount ?? 0
    const hasHistory = snapCount >= 2
    const snapLabel = hasHistory ? `${snapCount} pts` : 'no snapshots yet'
    return [
      { label: `Last 24h (${snapLabel})`, value: '24h' as RangeMode, disabled: !hasHistory },
      { label: `Last 3 days (${snapLabel})`, value: '3d' as RangeMode, disabled: !hasHistory },
      { label: '7 days (API sparkline)', value: '7d' as RangeMode },
      { label: `30 days (${snapLabel})`, value: '30d' as RangeMode, disabled: !hasHistory },
      { label: `90 days (${snapLabel})`, value: '90d' as RangeMode, disabled: !hasHistory },
      { label: `All collected (${snapCount} pts)`, value: 'all' as RangeMode, disabled: !hasHistory }
    ]
  })

  function convertRate(value: number | null | undefined): number | null {
    if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return null
    return invertRate.value ? 1 / value : value
  }

  function applyRateMode(series: ReturnType<typeof buildSeriesWithTargetSparkline>) {
    if (!series) return null
    if (!invertRate.value) return series
    return {
      ...series,
      primaryValue: convertRate(series.primaryValue) ?? series.primaryValue,
      sparkline: series.sparkline.map(v => convertRate(v)),
      history: series.history
        .map((p) => {
          const v = convertRate(p.v)
          return v === null ? null : { t: p.t, v }
        })
        .filter((p): p is { t: number, v: number } => p !== null)
    }
  }

  function buildDisplaySeriesFor(line: ResolvedLine): CurrencySeries | null {
    const t = targetLine.value
    if (!t) return null
    const hist = historyQuery.data.value?.points ?? {}
    const points = filterHistory(hist[line.id] ?? [], range.value)
    // Use both coin+target sparkline percent series to reconstruct absolute
    // values per point, then compute the cross-rate (sparkline is % change, not price).
    return applyRateMode(buildSeriesWithTargetSparkline(line, t, points))
  }

  const displaySeries = computed(() => {
    const t = targetLine.value
    if (!t) return []
    const out: CurrencySeries[] = []
    for (const id of selectedExistingIds.value) {
      const line = lineById.value.get(id)
      if (!line) continue
      if (!showExtreme.value && EXTREME_VALUE_IDS.has(id) && id !== targetId.value) continue
      const series = buildDisplaySeriesFor(line)
      if (series) out.push(series)
    }
    // Keep target out of chart unless explicitly selected (it would be a flat 1.0 line).
    return out
  })

  const targetName = computed(() => targetLine.value?.name ?? targetId.value ?? 'target')
  const primaryCurrencyName = computed(() => {
    const primary = exchangeData.value?.core.primary
    if (!primary) return null
    return lineById.value.get(primary)?.name ?? primary
  })
  const displayUnit = computed(() => invertRate.value ? 'selected currency' : targetName.value)
  const valueLabel = (lineName: string) => invertRate.value ? lineName : targetName.value
  const formatValue = (line: ResolvedLine) => {
    const t = targetLine.value
    if (!t) return '—'
    const raw = toTarget(line.primaryValue, t.primaryValue)
    const v = convertRate(raw)
    if (v === null) return '—'
    return `${formatRate(v)} ${valueLabel(line.name)}`
  }

  const lastUpdated = computed(() => {
    const ts = exchangeData.value?.fetchedAt
    if (!ts) return null
    return new Date(ts).toLocaleString()
  })

  const isEmptyPayload = computed(() => {
    const d = exchangeData.value
    if (!d) return false
    return (d.lines?.length ?? 0) === 0
  })

  const rateLimitHint = computed(() => {
    const err = exchangeQuery.error.value as { statusCode?: number, statusMessage?: string, message?: string } | null
    if (!err) return null
    const status = err.statusCode
    if (status === 429) return 'Rate limit reached (poe.ninja allows ~12 requests / 5 min). The server backs off automatically — please wait a moment and retry.'
    return err.statusMessage || err.message || 'Failed to load data.'
  })

  const showRateLimitBanner = computed(() => {
    const err = exchangeQuery.error.value as { statusCode?: number } | null
    return err?.statusCode === 429
  })

  const stats = computed(() => {
    const t = targetLine.value
    if (!t) return []
    const selected = displaySeries.value
    const divine = lineById.value.get('divine')
    const exalted = lineById.value.get('exalted')
    const chaos = lineById.value.get('chaos')
    const items: Array<{
      label: string
      value: string
      hint?: string
      image?: string
      sparkline?: Array<number | null>
      change?: number
    }> = []

    const miniFor = (line: ResolvedLine | undefined) => {
      if (!line) return undefined
      const s = buildDisplaySeriesFor(line)
      return s ? seriesForRange(s, range.value) : undefined
    }

    if (divine) {
      const mini = miniFor(divine)
      items.push({
        label: 'Divine Orb',
        value: formatValue(divine),
        image: divine.image,
        sparkline: mini?.sparkline,
        change: mini?.change
      })
    }
    if (exalted) {
      const mini = miniFor(exalted)
      items.push({
        label: 'Exalted Orb',
        value: formatValue(exalted),
        image: exalted.image,
        sparkline: mini?.sparkline,
        change: mini?.change
      })
    }
    if (chaos) {
      const mini = miniFor(chaos)
      items.push({
        label: 'Chaos Orb',
        value: formatValue(chaos),
        image: chaos.image,
        sparkline: mini?.sparkline,
        change: mini?.change
      })
    }
    items.push({ label: 'Selected', value: String(selected.length), hint: `of ${lines.value.length} in ${formatTypeLabel(type.value)}` })
    return items
  })

  const extremeSelected = computed(() => selectedExistingIds.value.filter(id => EXTREME_VALUE_IDS.has(id)))

  function formatTypeLabel(t: ExchangeType): string {
    return t.replace(/([a-z])([A-Z])/g, '$1 $2')
  }

  function selectDefaults() {
    const available = new Set(lines.value.map(l => l.id))
    const defaults = DEFAULT_CURRENCY_IDS.filter(id => available.has(id))
    selectedIds.value = defaults.length ? defaults : lines.value.slice(0, 6).map(l => l.id)
  }

  function clearSelection() {
    selectedIds.value = []
  }

  function toggleCurrency(id: string) {
    selectedIds.value = selectedIds.value.includes(id)
      ? selectedIds.value.filter(x => x !== id)
      : [...selectedIds.value, id]
  }

  return {
    // settings/state
    league,
    type,
    targetId,
    selectedIds,
    range,
    logScale,
    showExtreme,
    invertRate,
    // queries
    leaguesQuery,
    exchangeQuery,
    historyQuery,
    // derived
    lines,
    lineById,
    targetLine,
    targetName,
    primaryCurrencyName,
    displayUnit,
    provider,
    sparklineWindowHours,
    availableIdSet,
    currencyOptions,
    targetOptions,
    leagueOptions,
    typeOptions,
    rangeOptions,
    displaySeries,
    lastUpdated,
    isEmptyPayload,
    rateLimitHint,
    showRateLimitBanner,
    stats,
    extremeSelected,
    wantsHistory,
    // actions
    selectDefaults,
    clearSelection,
    toggleCurrency,
    formatTypeLabel
  }
}
