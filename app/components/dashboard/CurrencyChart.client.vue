<script setup lang="ts">
import { Line } from 'vue-chartjs'
import zoomPlugin from 'chartjs-plugin-zoom'
import {
  Chart as ChartJS,
  LinearScale,
  LogarithmicScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler,
  type ChartData,
  type Chart,
  type ChartOptions,
  type Plugin
} from 'chart.js'
import type { CurrencyPoint, CurrencySeries } from '~~/shared/types/poe'
import { DEFAULT_SNAPSHOT_INTERVAL_MINUTES } from '~~/shared/types/constants'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { formatChartNumber, formatTargetAmount, sparklineLabels } from '~/utils/rates'
import { compareText } from '~/utils/sort'
import { hexToRgba, seriesColor } from '~/utils/seriesColors'
import { toPercentSeries } from '~/utils/percentView'
import { buildCandles, candleAxisBounds, type Candle } from '~/utils/candles'
import { BOLLINGER_PERIOD, BOLLINGER_STD_DEV, bollingerBands, type ChartIndicator } from '~/utils/indicators'
import {
  MOVING_AVERAGE_PERIOD,
  bucketCoverage,
  chartBuckets,
  intervalMs,
  movingAverage as computeMovingAverage,
  type BucketCoverage,
  type ChartInterval,
  type ChartTimeline,
  type TimeWindow
} from '~/utils/chartInterval'
import { drawCandles, drawMissingBands, drawRangeBands, missingBands } from '~/utils/chartOverlays'
import { baseChartOptions, fixedAxisWidth, timeScaleOptions } from '~/utils/chartOptions'

ChartJS.register(LinearScale, LogarithmicScale, PointElement, LineElement, Tooltip, Legend, Filler, zoomPlugin)
ChartJS.defaults.font.family = '\'Archivo\', ui-sans-serif, system-ui, sans-serif'

type XYPoint = { x: number, y: number | null }

const { t, locale } = useI18n()
const props = defineProps<{
  series: CurrencySeries[]
  mode: '7d' | 'history'
  range: RangeMode
  targetName: string
  targetAmount?: number
  displayUnit: string
  invertRate: boolean
  logScale: boolean
  /** Draws the change since the start of each line instead of prices (line mode only). */
  percent?: boolean
  sparklineWindowHours?: number
  snapshotIntervalMinutes?: number
  interval?: ChartInterval | null
  window?: TimeWindow | null
  view?: TimeWindow | null
  dataStart?: number
  chartType?: 'line' | 'candles'
  indicators?: ChartIndicator[]
  loading?: boolean
  loadingLabel?: string
}>()

const emit = defineEmits<{ 'view-change': [view: TimeWindow | null] }>()

const chartRef = ref<{ chart?: Chart<'line'> } | null>(null)
const { highlightedId, highlight } = useHighlightedCurrency()
const { hovered, clearTooltip, tooltipOptions } = useChartTooltip()
const { isDark, colors } = useChartTheme()
function colorFor(_id: string, index: number): string {
  return seriesColor(index, isDark.value)
}

function seriesEmphasis(id: string, color: string) {
  const active = highlightedId.value
  if (!active || !props.series.some(s => s.id === active)) return { color, width: 2 }
  if (active === id) return { color, width: 3 }
  return { color: hexToRgba(color, isDark.value ? 0.2 : 0.25), width: 1.5 }
}

const percentMode = computed(() => Boolean(props.percent) && props.chartType !== 'candles')
const drawnSeries = computed(() => percentMode.value ? props.series.map(toPercentSeries) : props.series)
const logAxis = computed(() => props.logScale && !percentMode.value)

const historyTimeline = computed<ChartTimeline | null>(() => {
  if (props.mode !== 'history' || !props.interval || !props.window) return null
  const interval = props.interval
  const buckets = chartBuckets(props.window, interval)
  const pointMaps = drawnSeries.value.map(s => new Map(s.history.map(p => [p.t, p])))
  return { interval, buckets, pointMaps }
})

const sparklineTimestamps = computed<number[]>(() => {
  if (props.mode === 'history') return []
  const maxLen = Math.max(0, ...props.series.map(s => s.sparkline.length))
  const base = Array.from({ length: maxLen }, () => null as number | null)
  return sparklineLabels(base, props.sparklineWindowHours ?? 168).map(iso => new Date(iso).getTime())
})

const xBounds = computed<TimeWindow | null>(() => {
  if (props.mode === 'history') return props.window ?? null
  const ts = sparklineTimestamps.value
  const first = ts[0]
  const last = ts[ts.length - 1]
  return first !== undefined && last !== undefined && last > first ? { min: first, max: last } : null
})

const candleMaps = computed<Array<Map<number, Candle>>>(() => {
  const timeline = historyTimeline.value
  if (!timeline || props.chartType !== 'candles') return []
  const maxGap = intervalMs(timeline.interval) * 2
  return props.series.map(s => buildCandles(s.history, maxGap))
})

const coverageNow = computed(() => {
  void props.series
  return Date.now()
})

function coverageFor(start: number, end: number, point: CurrencyPoint | undefined): BucketCoverage | null {
  if (!point) return null
  return bucketCoverage(
    { t: start, end, n: point.n ?? 1 },
    props.snapshotIntervalMinutes ?? DEFAULT_SNAPSHOT_INTERVAL_MINUTES,
    { now: coverageNow.value, dataStart: props.dataStart }
  )
}

function isolatedPointRadius(data: XYPoint[]) {
  return (ctx: { dataIndex: number }) => {
    const i = ctx.dataIndex
    const missing = (p: XYPoint | undefined) => p === undefined || p.y === null
    if (missing(data[i])) return 0
    return missing(data[i - 1]) && missing(data[i + 1]) ? 4 : 0
  }
}

const candleCloses = computed(() => {
  const candles = candleMaps.value[0]
  return candles ? [...candles.values()].sort((a, b) => a.t - b.t).map(c => ({ t: c.t, v: c.c })) : []
})

const movingAverageData = computed<XYPoint[] | null>(() => {
  const timeline = historyTimeline.value
  if (!props.indicators?.includes('ma') || !timeline || !candleCloses.value.length) return null
  const byT = new Map(computeMovingAverage(candleCloses.value, MOVING_AVERAGE_PERIOD).map(p => [p.t, p.v]))
  return timeline.buckets.map(b => ({ x: b.center, y: byT.get(b.start) ?? null }))
})

const bollingerPoints = computed(() => {
  if (!props.indicators?.includes('bollinger') || !historyTimeline.value) return []
  return bollingerBands(candleCloses.value, BOLLINGER_PERIOD, BOLLINGER_STD_DEV)
})

const bollingerLabels = computed(() => ({
  upper: t('chart.bollingerUpper', { period: BOLLINGER_PERIOD, k: BOLLINGER_STD_DEV }),
  lower: t('chart.bollingerLower'),
  mid: t('chart.bollingerMid')
}))

const bollingerData = computed<{ upper: XYPoint[], mid: XYPoint[], lower: XYPoint[] } | null>(() => {
  const timeline = historyTimeline.value
  if (!timeline || !bollingerPoints.value.length) return null
  const byT = new Map(bollingerPoints.value.map(p => [p.t, p]))
  const pick = (key: 'upper' | 'mid' | 'lower') => timeline.buckets.map((b) => {
    const value = byT.get(b.start)?.[key]
    return { x: b.center, y: value !== undefined && (!props.logScale || value > 0) ? value : null }
  })
  return { upper: pick('upper'), mid: pick('mid'), lower: pick('lower') }
})

/** Small dots on purpose: pictures of 18 px pile up where lines are close to each other. The icons are in the tooltip. */
const hoverPoint = computed(() => ({
  pointHoverRadius: 4,
  pointHoverBorderWidth: 1.5,
  pointHoverBorderColor: isDark.value ? '#1e1915' : '#f8f6f1'
}))

const chartData = computed<ChartData<'line', XYPoint[]>>(() => {
  const timeline = historyTimeline.value
  if (props.mode === 'history') {
    if (!timeline) return { datasets: [] }
    const isCandles = props.chartType === 'candles'
    const datasets: ChartData<'line', XYPoint[]>['datasets'] = drawnSeries.value.map((s, i) => {
      const byT = timeline.pointMaps[i] ?? new Map<number, CurrencyPoint>()
      const c = colorFor(s.id, i)
      const data = timeline.buckets.map(b => ({ x: b.center, y: byT.get(b.start)?.v ?? null }))
      if (isCandles) {
        return {
          label: s.name,
          data,
          borderColor: c,
          backgroundColor: 'transparent',
          pointRadius: 0,
          pointHoverRadius: 0,
          borderWidth: 0,
          tension: 0,
          spanGaps: false
        }
      }
      const emphasis = seriesEmphasis(s.id, c)
      return {
        label: s.name,
        data,
        borderColor: emphasis.color,
        backgroundColor: c,
        pointRadius: isolatedPointRadius(data),
        ...hoverPoint.value,
        borderWidth: emphasis.width,
        tension: 0.15,
        spanGaps: Boolean(s.external)
      }
    })
    const bands = bollingerData.value
    if (isCandles && bands) {
      const color = isDark.value ? '#8fa8d8' : '#3f5f9e'
      const base = {
        borderColor: hexToRgba(color, 0.75),
        backgroundColor: hexToRgba(color, isDark.value ? 0.08 : 0.07),
        borderWidth: 1,
        pointRadius: 0,
        pointHoverRadius: 2,
        tension: 0.2,
        spanGaps: false
      }
      datasets.push(
        { ...base, label: bollingerLabels.value.upper, data: bands.upper, fill: false },
        { ...base, label: bollingerLabels.value.lower, data: bands.lower, fill: '-1' },
        { ...base, label: bollingerLabels.value.mid, data: bands.mid, fill: false, borderDash: [2, 3], backgroundColor: color }
      )
    }
    const ma = movingAverageData.value
    if (isCandles && ma) {
      datasets.push({
        label: t('chart.movingAverageLabel', { period: MOVING_AVERAGE_PERIOD }),
        data: ma,
        borderColor: colors.value.accent,
        backgroundColor: colors.value.accent,
        borderDash: [5, 4],
        borderWidth: 1.5,
        pointRadius: 0,
        pointHoverRadius: 3,
        tension: 0.2,
        spanGaps: false
      })
    }
    return { datasets }
  }

  const ts = sparklineTimestamps.value
  const maxLen = ts.length
  return {
    datasets: drawnSeries.value.map((s, i) => {
      const c = colorFor(s.id, i)
      // pad to maxLen on the left so shorter sparklines align to the end (most recent)
      const pad = Math.max(0, maxLen - s.sparkline.length)
      const values = [...Array.from({ length: pad }, () => null), ...s.sparkline]
      const emphasis = seriesEmphasis(s.id, c)
      return {
        label: s.name,
        data: values.map((y, index) => ({ x: ts[index] ?? 0, y })),
        borderColor: emphasis.color,
        backgroundColor: c,
        pointRadius: 0,
        ...hoverPoint.value,
        borderWidth: emphasis.width,
        tension: 0.25,
        spanGaps: true
      }
    })
  }
})

const gaps = computed(() => {
  const timeline = historyTimeline.value
  return timeline ? missingBands(timeline.buckets, bucket => timeline.pointMaps.some(map => map.has(bucket.start))) : []
})

const missingDataPlugin: Plugin<'line'> = {
  id: 'missingDataBands',
  beforeDatasetsDraw(chart) {
    drawMissingBands(chart, gaps.value, {
      isDark: isDark.value,
      fontFamily: String(ChartJS.defaults.font.family),
      label: band => band.leading ? t('chart.noDataYet') : t('chart.noData')
    })
  }
}

const historyOverlayPlugin: Plugin<'line'> = {
  id: 'historyOhlcOverlay',
  beforeDatasetsDraw(chart) {
    const timeline = historyTimeline.value
    if (!timeline) return
    if (props.chartType === 'candles') {
      drawCandles(chart, timeline.buckets, {
        up: colors.value.up,
        down: colors.value.down,
        hollow: isDark.value ? '#1a1612' : '#f7f2e8',
        candlesAt: bucket => timeline.pointMaps.map((map, index) => ({
          candle: candleMaps.value[index]?.get(bucket.start),
          coverage: coverageFor(bucket.start, bucket.end, map.get(bucket.start))
        }))
      })
      return
    }
    drawRangeBands(chart, timeline.buckets, timeline.pointMaps.flatMap((points, index) => {
      const series = props.series[index]
      return series ? [{ points, color: hexToRgba(colorFor(series.id, index), isDark.value ? 0.16 : 0.12) }] : []
    }), { allowNegative: percentMode.value })
  }
}

const visibleRange = computed<TimeWindow | null>(() => props.view ?? xBounds.value)

const candleBounds = computed(() => {
  const timeline = historyTimeline.value
  if (!timeline || props.chartType !== 'candles') return null
  return candleAxisBounds({
    candles: candleMaps.value.flatMap(map => [...map.values()]),
    bands: bollingerPoints.value,
    interval: timeline.interval,
    visible: visibleRange.value,
    logScale: props.logScale
  })
})

const minZoomRange = computed(() => {
  const snapshotMs = (props.snapshotIntervalMinutes ?? DEFAULT_SNAPSHOT_INTERVAL_MINUTES) * 60 * 1000
  return Math.max(6 * snapshotMs, 6 * 60 * 60 * 1000)
})
const { zoomOptions, resetZoom } = useChartZoom({
  chart: () => chartRef.value?.chart,
  bounds: xBounds,
  minRange: minZoomRange,
  onView: view => emit('view-change', view)
})
defineExpose({ resetZoom })

const tooltipContent = useCurrencyChartTooltip({
  props,
  hovered,
  timeline: historyTimeline,
  candles: candleMaps,
  sparklineTimestamps,
  percentMode,
  colorFor,
  coverageFor,
  datasets: computed(() => chartData.value.datasets)
})

const chartOptions = computed<ChartOptions<'line'>>(() => {
  const bounds = candleBounds.value
  const seriesCount = props.series.length
  return {
    ...baseChartOptions(),
    plugins: {
      legend: {
        display: true,
        position: 'bottom',
        onHover: (_event, item) => {
          const id = item.datasetIndex !== undefined && item.datasetIndex < seriesCount
            ? props.series[item.datasetIndex]?.id
            : undefined
          highlight(id ?? null)
        },
        onLeave: () => highlight(null),
        labels: {
          color: colors.value.text,
          boxWidth: 10,
          boxHeight: 10,
          usePointStyle: true,
          pointStyle: 'circle',
          padding: 14,
          font: { size: 11 },
          sort: (a, b) => compareText(a.text, b.text),
          filter: item => item.text !== bollingerLabels.value.lower && item.text !== bollingerLabels.value.mid
        }
      },
      zoom: zoomOptions.value,
      tooltip: tooltipOptions
    },
    scales: {
      x: timeScaleOptions({ colors: colors.value, locale: locale.value, view: visibleRange.value }),
      y: {
        type: logAxis.value ? 'logarithmic' : 'linear',
        min: bounds?.min,
        max: bounds?.max,
        grid: { color: ctx => percentMode.value && ctx.tick?.value === 0 ? colors.value.guide : colors.value.grid },
        afterFit: fixedAxisWidth,
        ticks: {
          color: colors.value.text,
          callback: (tickValue, index, ticks) => {
            // Chart.js may pass formatted strings in some modes; also use tick.label when present.
            const raw = (ticks[index] as { value?: number, label?: string } | undefined)?.value ?? tickValue
            const n = typeof raw === 'number' ? raw : Number(raw)
            if (!Number.isFinite(n)) return String(tickValue)
            return percentMode.value ? `${n > 0 ? '+' : ''}${formatChartNumber(n)}%` : formatChartNumber(n)
          }
        },
        title: {
          display: true,
          text: percentMode.value
            ? t('chart.axisPercent')
            : props.invertRate
              ? t('chart.axisValueInverted', { amount: formatTargetAmount(props.targetAmount ?? 1), target: props.targetName })
              : t('chart.axisValueIn', { target: props.targetName }),
          color: colors.value.text,
          font: { size: 11 }
        }
      }
    }
  }
})
</script>

<template>
  <div
    class="relative h-[320px] sm:h-[420px] w-full"
    @dblclick="resetZoom"
  >
    <div
      v-if="loading"
      class="h-full w-full flex items-center justify-center"
    >
      <div class="flex items-center gap-2 text-sm text-muted">
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin"
        />
        {{ loadingLabel ?? t('chart.loading') }}
      </div>
    </div>
    <div
      v-else-if="series.length === 0"
      class="h-full w-full flex items-center justify-center"
    >
      <p class="text-sm text-muted">
        {{ t('chart.noSeries') }}
      </p>
    </div>
    <template v-else>
      <Line
        ref="chartRef"
        :data="chartData"
        :options="chartOptions"
        :plugins="[missingDataPlugin, historyOverlayPlugin]"
      />
      <DashboardChartTooltip
        :anchor="hovered?.anchor"
        :content="tooltipContent"
        @gone="clearTooltip"
      />
    </template>
  </div>
</template>
