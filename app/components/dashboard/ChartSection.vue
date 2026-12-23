<script setup lang="ts">
import type { CurrencySeries } from '~~/shared/types/poe'
import type { ResolvedLine } from '~/utils/rates'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { DEFAULT_SNAPSHOT_INTERVAL_MINUTES, TRADE_TOTAL_MATCHES_CAP, formatSnapshotIntervalLabel } from '~~/shared/types/constants'
import { formatCompact, formatTargetAmount, rangeToMs } from '~/utils/rates'
import { buildCandles, flatCandleShare } from '~/utils/candles'
import { CHART_INDICATORS, OVERLAY_INDICATORS, PANEL_INDICATORS, indicatorMinCandles, type ChartIndicator } from '~/utils/indicators'
import { isExternalRange } from '~/utils/historySource'
import type { LayoutPage } from '~/utils/layoutSections'
import {
  CHART_INTERVAL_MINUTES,
  MOVING_AVERAGE_PERIOD,
  PARTIAL_COVERAGE_THRESHOLD,
  aggregateToInterval,
  availableIntervals,
  averageToInterval,
  bucketStart,
  intervalMs,
  isIntervalUsable,
  nextBucketStart,
  pickAutoInterval,
  resolveInterval,
  type ChartInterval,
  type ChartIntervalSetting
} from '~/utils/chartInterval'

const { t } = useI18n()
const { tradeIntervalMinutes } = useAppFeatures()
const props = defineProps<{
  series: CurrencySeries[]
  range: RangeMode
  targetName: string
  targetAmount?: number
  displayUnit: string
  invertRate: boolean
  provider: string
  sparklineWindowHours: number
  snapshotIntervalMinutes?: number
  dataStart?: number
  allowCandles?: boolean
  allowPercent?: boolean
  showChange?: boolean
  demoMode?: boolean
  tracked?: boolean
  demoPreparing?: boolean
  sourceNote?: string | null
  volumeUnit?: string | null
  loading: boolean
  extremeSelected: string[]
  /** Prices so far apart that the lines flatten each other. */
  wideSpread?: boolean
  lineById: Map<string, ResolvedLine>
  layoutPage?: LayoutPage
}>()

const logScale = defineModel<boolean>('logScale', { required: true })
const percentView = defineModel<boolean>('percentView', { default: false })
const intervalSetting = defineModel<ChartIntervalSetting>('interval', { default: 'auto' })
const indicators = defineModel<ChartIndicator[]>('indicators', { default: () => [] })

const tradeIntervalLabel = computed(() => formatSnapshotIntervalLabel(tradeIntervalMinutes.value))
const snapshotMinutes = computed(() => props.snapshotIntervalMinutes ?? DEFAULT_SNAPSHOT_INTERVAL_MINUTES)
const snapshotIntervalLabel = computed(() => formatSnapshotIntervalLabel(snapshotMinutes.value))
const isHistory = computed(() => !isExternalRange(props.range, props.tracked))
const { isHidden } = useLayoutPreferences()
const changeVisible = computed(() => !props.layoutPage || !isHidden(props.layoutPage, 'change'))
const volumeVisible = computed(() => !props.layoutPage || !isHidden(props.layoutPage, 'volume'))

const chart = ref<{ resetZoom?: () => void } | null>(null)
const zoomKeyLabel = ref('Ctrl')
const chartType = ref<'line' | 'candles'>('line')
const viewWindow = ref<{ min: number, max: number } | null>(null)
const effectiveChartType = computed<'line' | 'candles'>(() =>
  props.allowCandles && isHistory.value ? chartType.value : 'line'
)

const percent = computed(() => Boolean(props.allowPercent) && percentView.value && effectiveChartType.value === 'line')

const dataBounds = computed<{ start: number, end: number } | null>(() => {
  let start = Number.POSITIVE_INFINITY
  let end = Number.NEGATIVE_INFINITY
  for (const s of props.series) {
    for (const p of s.history) {
      start = Math.min(start, p.t)
      end = Math.max(end, p.t)
    }
  }
  return Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null
})
const fullWindow = computed<{ start: number, end: number } | null>(() => {
  if (!isHistory.value) return null
  const ms = rangeToMs(props.range)
  if (ms !== null) {
    const end = Date.now()
    return { start: end - ms, end }
  }
  const data = dataBounds.value
  return data ? { start: data.start, end: Math.max(data.end, data.start + 1) } : null
})

const intervalOptions = computed(() => availableIntervals(props.snapshotIntervalMinutes))
const fullSpan = computed(() => fullWindow.value ? fullWindow.value.end - fullWindow.value.start : 0)
const visibleSpan = computed(() => viewWindow.value ? viewWindow.value.max - viewWindow.value.min : fullSpan.value)
const intervalKind = computed<'candles' | 'line'>(() => effectiveChartType.value === 'candles' ? 'candles' : 'line')
const autoInterval = computed(() => pickAutoInterval(visibleSpan.value, intervalKind.value, intervalOptions.value))
const interval = computed<ChartInterval | null>(() => {
  if (!isHistory.value) return null
  if (intervalSetting.value === 'auto') return autoInterval.value
  return resolveInterval(intervalSetting.value, fullSpan.value, intervalKind.value, intervalOptions.value)
})

const intervalItems = computed(() => [
  { label: t('chart.intervalAuto', { interval: t(`chart.intervalLabels.${autoInterval.value}`) }), value: 'auto' as ChartIntervalSetting },
  ...intervalOptions.value.map(option => ({
    label: t(`chart.intervalLabels.${option}`),
    value: option as ChartIntervalSetting,
    disabled: !isIntervalUsable(fullSpan.value, option) || (fullSpan.value > 0 && fullSpan.value < intervalMs(option))
  }))
])

const chartWindow = computed<{ min: number, max: number } | null>(() => {
  const window = fullWindow.value
  const step = interval.value
  if (!window || !step) return null
  const min = bucketStart(window.start, step)
  return { min, max: nextBucketStart(bucketStart(window.end, step), step) }
})

const aggregatedSeries = computed<CurrencySeries[]>(() => {
  const step = interval.value
  if (!step) return props.series
  return props.series.map(s => ({
    ...s,
    history: aggregateToInterval(s.history, step),
    volumeHistory: averageToInterval(s.volumeHistory, step)
  }))
})

const intervalLabel = computed(() => interval.value ? t(`chart.intervalLabels.${interval.value}`) : '')
const timeZone = computed(() => {
  if (!import.meta.client) return ''
  return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
})
const aggregatedNote = computed(() =>
  interval.value ? t('chart.aggregated', { interval: intervalLabel.value, timeZone: timeZone.value }) : ''
)
const volumeDescription = computed(() => t('chart.volumeDescription', {
  unit: props.volumeUnit ? t('chart.volumeUnitSuffix', { unit: props.volumeUnit }) : ''
}))
const demoBuild = useDemoBuild()
const sourceKind = computed<'external' | 'demoTrend' | 'demo' | 'snapshots'>(() => {
  if (!isHistory.value) return demoBuild ? 'demoTrend' : 'external'
  return props.demoMode ? 'demo' : 'snapshots'
})
const sourceBadge = computed(() => {
  switch (sourceKind.value) {
    case 'external': return { icon: 'i-lucide-globe', label: t('chart.badgeApi', { provider: props.provider }) }
    case 'demo':
    case 'demoTrend': return { icon: 'i-lucide-flask-conical', label: t('chart.badgeDemo') }
    default: return { icon: 'i-lucide-database', label: props.tracked ? t('chart.badgeTracked') : t('chart.badgeSnapshots') }
  }
})
const loadingLabel = computed(() =>
  props.demoPreparing ? t('chart.preparingDemo') : t('chart.loading')
)

const candleHint = computed(() => {
  const step = interval.value
  if (effectiveChartType.value !== 'candles' || !step) return null
  const singleSnapshot = CHART_INTERVAL_MINUTES[step] <= snapshotMinutes.value
  const candles = aggregatedSeries.value.flatMap(s => [...buildCandles(s.history, intervalMs(step) * 2).values()])
  const mostlyFlat = candles.length > 0 && flatCandleShare(candles) >= 0.5
  const parts = [
    singleSnapshot ? t('chart.candlesRawHint', { interval: snapshotIntervalLabel.value }) : null,
    mostlyFlat ? t('chart.candlesFlatHint') : null
  ].filter((part): part is string => Boolean(part))
  return parts.length ? parts.join(' ') : null
})
const indicatorItems = computed(() => CHART_INDICATORS.map(value => ({
  value,
  label: t(`chart.indicators.${value}`, { period: MOVING_AVERAGE_PERIOD })
})))
const indicatorsActive = computed(() => effectiveChartType.value === 'candles' ? indicators.value : [])
const primaryCloses = computed(() => {
  const step = interval.value
  const first = aggregatedSeries.value[0]
  if (!step || !first || effectiveChartType.value !== 'candles') return []
  return [...buildCandles(first.history, intervalMs(step) * 2).values()]
    .sort((a, b) => a.t - b.t)
    .map(candle => ({ t: candle.t, v: candle.c }))
})
const panelIndicators = computed(() => indicatorsActive.value.filter((value): value is 'rsi' | 'volatility' => PANEL_INDICATORS.includes(value)))
const overlayHint = computed(() => {
  const missing = indicatorsActive.value
    .filter(value => OVERLAY_INDICATORS.includes(value) && primaryCloses.value.length < indicatorMinCandles(value))
  if (!missing.length) return null
  return t('chart.indicatorOverlayNotEnough', {
    names: missing.map(value => t(`chart.indicators.${value}`, { period: MOVING_AVERAGE_PERIOD })).join(', '),
    needed: Math.max(...missing.map(indicatorMinCandles)),
    count: primaryCloses.value.length
  })
})
const indicatorSeriesNote = computed(() => {
  if (!indicatorsActive.value.length || aggregatedSeries.value.length < 2) return null
  return t('chart.indicatorFirstSeries', { name: aggregatedSeries.value[0]?.name ?? '' })
})

const candleLegend = computed(() =>
  effectiveChartType.value === 'candles'
    ? t('chart.candleLegend', { percent: Math.round(PARTIAL_COVERAGE_THRESHOLD * 100) })
    : null
)

watch(() => props.range, () => nextTick(resetZoom))

onMounted(() => {
  if (props.allowCandles && indicators.value.length) chartType.value = 'candles'
  if (/Mac|iPhone|iPad/.test(navigator.platform ?? navigator.userAgent)) zoomKeyLabel.value = '\u2318'
})

function resetZoom() {
  viewWindow.value = null
  chart.value?.resetZoom?.()
}
</script>

<template>
  <section class="min-w-0 border border-default bg-elevated">
    <header class="flex flex-col gap-3 border-b border-default px-4 py-3 md:flex-row md:items-center md:justify-between sm:px-5">
      <div class="min-w-0 space-y-0.5">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('chart.title') }}
          </h2>
          <span
            class="inline-flex items-center gap-1 font-condensed text-xs font-semibold tracking-[0.12em] uppercase"
            :class="sourceKind === 'external' ? 'text-info' : 'text-primary'"
          >
            <UIcon
              :name="sourceBadge.icon"
              class="size-3.5 shrink-0"
              aria-hidden="true"
            />
            {{ sourceBadge.label }}
          </span>
        </div>
        <p class="layout-hint text-xs text-muted">
          <span v-if="sourceKind === 'external'">{{ t('chart.subtitle7d', { provider }) }}</span>
          <span v-else-if="sourceKind === 'demoTrend'">{{ t('demoBuild.chartSubtitle7d') }}</span>
          <span v-else-if="demoMode">{{ t(demoBuild ? 'demoBuild.chartSubtitle' : 'chart.subtitleDemo', { interval: snapshotIntervalLabel, agg: aggregatedNote }) }}</span>
          <span v-else-if="tracked">{{ t('chart.subtitleTrackedSnapshots', { interval: snapshotIntervalLabel, tradeInterval: tradeIntervalLabel, agg: aggregatedNote }) }}</span>
          <span v-else>{{ t('chart.subtitleSnapshots', { interval: snapshotIntervalLabel, agg: aggregatedNote }) }}</span>
        </p>
        <p
          v-if="sourceNote"
          class="text-xs text-dimmed"
        >
          {{ sourceNote }}
        </p>
      </div>

      <div class="flex shrink-0 flex-wrap items-center gap-3">
        <div
          v-if="isHistory"
          class="inline-flex items-center gap-2"
        >
          <span class="text-xs text-muted">{{ t('chart.interval') }}</span>
          <UTooltip
            :text="t('chart.intervalHelp')"
            :delay-duration="300"
          >
            <USelect
              v-model="intervalSetting"
              :items="intervalItems"
              value-key="value"
              label-key="label"
              size="xs"
              class="w-36"
              :aria-label="t('chart.interval')"
            />
          </UTooltip>
        </div>
        <div
          v-if="allowCandles && isHistory"
          class="inline-flex"
          role="radiogroup"
          :aria-label="t('chart.title')"
        >
          <button
            v-for="(mode, index) in (['line', 'candles'] as const)"
            :key="mode"
            type="button"
            role="radio"
            :aria-checked="effectiveChartType === mode"
            class="h-7 border px-3 font-condensed text-sm font-medium transition-colors"
            :class="[
              index > 0 ? '-ml-px' : '',
              effectiveChartType === mode
                ? 'relative z-10 border-primary bg-primary text-inverted'
                : 'border-accented text-toned hover:bg-muted hover:text-highlighted'
            ]"
            @click="chartType = mode"
          >
            {{ mode === 'line' ? t('chart.line') : t('chart.candles') }}
          </button>
        </div>
        <div
          v-if="effectiveChartType === 'candles'"
          class="inline-flex items-center gap-2"
        >
          <span class="text-xs text-muted">{{ t('chart.indicatorsLabel') }}</span>
          <USelectMenu
            v-model="indicators"
            :items="indicatorItems"
            value-key="value"
            label-key="label"
            multiple
            :search-input="false"
            :placeholder="t('chart.indicatorsNone')"
            size="xs"
            class="w-48"
            :aria-label="t('chart.indicatorsLabel')"
          />
        </div>
        <UButton
          v-if="viewWindow"
          color="neutral"
          variant="outline"
          size="xs"
          icon="i-lucide-rotate-ccw"
          @click="resetZoom"
        >
          {{ t('chart.resetZoom') }}
        </UButton>
        <div
          v-if="allowPercent"
          class="inline-flex"
          role="radiogroup"
          :aria-label="t('chart.valueView')"
        >
          <button
            v-for="(asPercent, index) in [false, true]"
            :key="String(asPercent)"
            type="button"
            role="radio"
            :aria-checked="percent === asPercent"
            :title="asPercent ? t('chart.viewPercentHint') : undefined"
            class="h-7 border px-3 font-condensed text-sm font-medium whitespace-nowrap transition-colors"
            :class="[
              index > 0 ? '-ml-px' : '',
              percent === asPercent
                ? 'relative z-10 border-primary bg-primary text-inverted'
                : 'border-accented text-toned hover:bg-muted hover:text-highlighted'
            ]"
            @click="percentView = asPercent"
          >
            {{ asPercent ? t('chart.viewPercent') : t('chart.viewPrice') }}
          </button>
        </div>
        <label
          v-if="!percent"
          class="inline-flex cursor-pointer items-center gap-2 text-xs text-muted select-none"
        >
          <USwitch
            v-model="logScale"
            size="sm"
          />
          <span>{{ t('chart.logScale') }}</span>
        </label>
      </div>
    </header>

    <div class="space-y-3 px-2 pt-4 pb-3 sm:px-4">
      <UAlert
        v-if="extremeSelected.length && !logScale && !percent"
        color="neutral"
        variant="subtle"
        icon="i-lucide-info"
        :description="t(allowPercent ? 'chart.extremeWarningPercent' : 'chart.extremeWarning', { names: extremeSelected.map(id => lineById.get(id)?.name ?? id).join(', ') })"
        class="mx-2 w-auto sm:mx-1"
      />

      <UAlert
        v-else-if="wideSpread && allowPercent && !logScale && !percent"
        color="neutral"
        variant="subtle"
        icon="i-lucide-percent"
        :description="t('chart.wideSpread')"
        :actions="[{ label: t('chart.viewPercent'), color: 'primary', variant: 'outline', onClick: () => { percentView = true } }]"
        orientation="horizontal"
        class="mx-2 w-auto sm:mx-1"
      />

      <UAlert
        v-if="overlayHint"
        color="neutral"
        variant="subtle"
        icon="i-lucide-chart-spline"
        :description="overlayHint"
        class="mx-2 w-auto sm:mx-1"
      />

      <UAlert
        v-if="candleHint"
        color="neutral"
        variant="subtle"
        icon="i-lucide-chart-candlestick"
        :description="candleHint"
        class="mx-2 w-auto sm:mx-1"
      />

      <DashboardCurrencyChart
        ref="chart"
        :series="aggregatedSeries"
        :mode="isHistory ? 'history' : '7d'"
        :range="range"
        :target-name="targetName"
        :target-amount="targetAmount"
        :display-unit="displayUnit"
        :invert-rate="invertRate"
        :log-scale="logScale"
        :percent="percent"
        :sparkline-window-hours="sparklineWindowHours"
        :snapshot-interval-minutes="snapshotMinutes"
        :interval="interval"
        :window="chartWindow"
        :view="viewWindow"
        :data-start="dataStart"
        :chart-type="effectiveChartType"
        :indicators="indicatorsActive"
        :loading="loading"
        :loading-label="loadingLabel"
        @view-change="viewWindow = $event"
      />

      <div
        v-if="panelIndicators.length && interval && chartWindow"
        class="space-y-3 border-t border-default pt-3"
      >
        <DashboardIndicatorPanel
          v-for="kind in panelIndicators"
          :key="kind"
          :kind="kind"
          :closes="primaryCloses"
          :interval="interval"
          :window="chartWindow"
          :view="viewWindow"
        />
      </div>

      <p
        v-if="indicatorSeriesNote"
        class="px-2 text-[11px] text-dimmed sm:px-1"
      >
        {{ indicatorSeriesNote }}
      </p>

      <p
        v-if="candleLegend"
        class="layout-hint px-2 text-[11px] text-dimmed sm:px-1"
      >
        {{ candleLegend }}
      </p>

      <p class="layout-hint px-2 text-[11px] text-dimmed sm:px-1">
        {{ t('chart.zoomHelp', { modifier: zoomKeyLabel }) }}
      </p>
    </div>

    <div
      v-if="showChange && isHistory && changeVisible"
      class="border-t border-default px-2 pt-4 pb-3 sm:px-4"
    >
      <div class="mb-2 flex items-start justify-between gap-3 px-2 sm:px-1">
        <div class="min-w-0">
          <h3 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('chart.changeTitle') }}
          </h3>
          <p class="layout-hint text-xs text-muted">
            {{ t('chart.changeDescription', { interval: intervalLabel }) }}
          </p>
        </div>
        <LayoutHideButton
          v-if="layoutPage"
          :page="layoutPage"
          section="change"
        />
      </div>
      <DashboardPriceChangeChart
        :series="aggregatedSeries[0] ?? null"
        :interval="interval"
        :window="chartWindow"
        :view="viewWindow"
        :loading="loading"
      />
    </div>

    <div
      v-if="isHistory && volumeVisible"
      class="border-t border-default px-2 pt-4 pb-3 sm:px-4"
    >
      <div class="mb-2 flex items-start justify-between gap-3 px-2 sm:px-1">
        <div class="min-w-0">
          <h3 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ tracked ? t('chart.listingsTitle') : t('chart.volumeTitle') }}
          </h3>
          <p class="layout-hint text-xs text-muted">
            {{ tracked ? t('chart.listingsDescription', { cap: formatCompact(TRADE_TOTAL_MATCHES_CAP) }) : volumeDescription }}
          </p>
        </div>
        <LayoutHideButton
          v-if="layoutPage"
          :page="layoutPage"
          section="volume"
        />
      </div>
      <DashboardCurrencyVolumeChart
        :series="aggregatedSeries"
        :interval="interval"
        :window="chartWindow"
        :view="viewWindow"
        :volume-unit="volumeUnit"
        :listings="tracked"
        :loading="loading"
      />
    </div>

    <div
      v-else-if="volumeVisible"
      class="layout-hint flex items-start gap-2 border-t border-default px-4 py-2.5 text-xs text-muted sm:px-5"
    >
      <UIcon
        name="i-lucide-chart-column"
        class="mt-0.5 size-3.5 shrink-0 text-dimmed"
      />
      <p class="min-w-0 flex-1">
        <span class="font-medium text-toned">{{ t('chart.volumeTitle') }}:</span>
        {{ t('chart.volumeExternalHint', { provider }) }}
      </p>
      <LayoutHideButton
        v-if="layoutPage"
        :page="layoutPage"
        section="volume"
      />
    </div>

    <footer class="layout-hint flex flex-col gap-1 border-t border-default px-4 py-2.5 text-[11px] text-dimmed sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <p>
        <span v-if="percent">{{ t('chart.percentShown', { target: targetName }) }}</span>
        <span v-else-if="invertRate">{{ t('chart.invertValues', { unit: t('common.selectedCurrency'), amount: formatTargetAmount(targetAmount ?? 1), target: targetName }) }}</span>
        <span v-else>{{ t('chart.valuesShownIn', { target: targetName }) }}</span>
      </p>
      <p class="font-mono text-[11px]">
        {{ invertRate ? 'price = primaryValue(target) / primaryValue(coin)' : 'price = primaryValue(coin) / primaryValue(target)' }}
      </p>
    </footer>
  </section>
</template>
