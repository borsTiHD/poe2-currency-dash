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
import { formatChange, formatChartNumber, formatTargetAmount, relativeLabel, sparklineLabels } from '~/utils/rates'
import { compareText } from '~/utils/sort'
import { seriesColor } from '~/utils/seriesColors'
import { toPercentSeries } from '~/utils/percentView'
import { buildCandles, type Candle } from '~/utils/candles'
import { BOLLINGER_PERIOD, BOLLINGER_STD_DEV, bollingerBands, type ChartIndicator } from '~/utils/indicators'
import {
  CHART_Y_AXIS_WIDTH,
  MOVING_AVERAGE_PERIOD,
  bucketCoverage,
  bucketGrid,
  formatBucketRange,
  formatTimeTick,
  intervalMs,
  movingAverage as computeMovingAverage,
  nextBucketStart,
  tickStepIsSubDay,
  timeTicks,
  type BucketCoverage,
  type ChartInterval
} from '~/utils/chartInterval'

ChartJS.register(LinearScale, LogarithmicScale, PointElement, LineElement, Tooltip, Legend, Filler, zoomPlugin)
ChartJS.defaults.font.family = '\'Archivo\', ui-sans-serif, system-ui, sans-serif'

type ViewWindow = { min: number, max: number }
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
  window?: ViewWindow | null
  view?: ViewWindow | null
  dataStart?: number
  chartType?: 'line' | 'candles'
  indicators?: ChartIndicator[]
  loading?: boolean
  loadingLabel?: string
}>()

const emit = defineEmits<{ 'view-change': [view: ViewWindow | null] }>()

const chartRef = ref<{ chart?: Chart<'line'> } | null>(null)
const { highlightedId, highlight } = useHighlightedCurrency()
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')
// chartjs-plugin-zoom accepts a single modifier key, so map it per platform.
const zoomModifier = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? navigator.userAgent)
  ? 'meta'
  : 'ctrl'

let viewTimer: ReturnType<typeof setTimeout> | null = null

function scheduleViewSync(chart: Chart) {
  if (viewTimer) clearTimeout(viewTimer)
  viewTimer = setTimeout(() => {
    viewTimer = null
    const scale = chart.scales.x
    const full = xBounds.value
    if (!scale || !full) return
    const min = scale.min
    const max = scale.max
    const tolerance = (full.max - full.min) * 0.005
    if (Math.abs(min - full.min) <= tolerance && Math.abs(max - full.max) <= tolerance) {
      emit('view-change', null)
      return
    }
    emit('view-change', { min, max })
  }, 150)
}

function resetZoom() {
  if (viewTimer) clearTimeout(viewTimer)
  viewTimer = null
  emit('view-change', null)
  const chart = chartRef.value?.chart
  if (chart) chart.resetZoom()
}

onBeforeUnmount(() => {
  if (viewTimer) clearTimeout(viewTimer)
})

defineExpose({ resetZoom })

function colorFor(_id: string, index: number): string {
  return seriesColor(index, isDark.value)
}

function seriesEmphasis(id: string, color: string) {
  const active = highlightedId.value
  if (!active || !props.series.some(s => s.id === active)) return { color, width: 2 }
  if (active === id) return { color, width: 3 }
  return { color: hexToRgba(color, isDark.value ? 0.2 : 0.25), width: 1.5 }
}

const iconCache = new Map<string, HTMLCanvasElement | 'pending' | 'error'>()
const iconTick = ref(0)

function pointStyleFor(image: string | undefined): HTMLCanvasElement | 'circle' {
  const url = itemIconUrl(image)
  if (!url) return 'circle'
  const cached = iconCache.get(url)
  if (cached instanceof HTMLCanvasElement) return cached
  if (cached === 'pending' || cached === 'error') return 'circle'
  iconCache.set(url, 'pending')
  const img = new Image()
  img.decoding = 'async'
  img.onload = () => {
    const size = 18
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.drawImage(img, 0, 0, size, size)
      iconCache.set(url, canvas)
      iconTick.value++
    } else {
      iconCache.set(url, 'error')
    }
  }
  img.onerror = () => {
    iconCache.set(url, 'error')
  }
  img.src = url
  return 'circle'
}

interface Bucket {
  start: number
  end: number
  center: number
}

interface HistoryTimeline {
  interval: ChartInterval
  buckets: Bucket[]
  pointMaps: Array<Map<number, CurrencyPoint>>
}

const percentMode = computed(() => Boolean(props.percent) && props.chartType !== 'candles')
const drawnSeries = computed(() => percentMode.value ? props.series.map(toPercentSeries) : props.series)
const logAxis = computed(() => props.logScale && !percentMode.value)

const historyTimeline = computed<HistoryTimeline | null>(() => {
  if (props.mode !== 'history' || !props.interval || !props.window) return null
  const interval = props.interval
  const buckets = bucketGrid(props.window.min, props.window.max - 1, interval).map((start) => {
    const end = nextBucketStart(start, interval)
    return { start, end, center: start + (end - start) / 2 }
  })
  const pointMaps = drawnSeries.value.map(s => new Map(s.history.map(p => [p.t, p])))
  return { interval, buckets, pointMaps }
})

const sparklineTimestamps = computed<number[]>(() => {
  if (props.mode === 'history') return []
  const maxLen = Math.max(0, ...props.series.map(s => s.sparkline.length))
  const base = Array.from({ length: maxLen }, () => null as number | null)
  return sparklineLabels(base, props.sparklineWindowHours ?? 168).map(iso => new Date(iso).getTime())
})

const xBounds = computed<ViewWindow | null>(() => {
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

const chartData = computed<ChartData<'line', XYPoint[]>>(() => {
  // depend on async icon loads so chart re-renders when icons become available
  void iconTick.value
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
        pointHoverRadius: 4,
        pointStyle: pointStyleFor(s.image),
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
        borderColor: isDark.value ? '#d9b25f' : '#9a6f22',
        backgroundColor: isDark.value ? '#d9b25f' : '#9a6f22',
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
        pointHoverRadius: 4,
        pointStyle: pointStyleFor(s.image),
        borderWidth: emphasis.width,
        tension: 0.25,
        spanGaps: true
      }
    })
  }
})

const missingBands = computed<Array<{ from: number, to: number, leading: boolean }>>(() => {
  const timeline = historyTimeline.value
  if (!timeline) return []
  const bands: Array<{ from: number, to: number, leading: boolean }> = []
  let start: Bucket | null = null
  let prev: Bucket | null = null
  let leading = true
  for (const bucket of timeline.buckets) {
    const has = timeline.pointMaps.some(map => map.has(bucket.start))
    if (!has && !start) start = bucket
    if (has) {
      if (start && prev) bands.push({ from: start.start, to: prev.end, leading })
      start = null
      leading = false
    }
    prev = bucket
  }
  if (start && prev) bands.push({ from: start.start, to: prev.end, leading })
  return bands
})

const missingDataPlugin: Plugin<'line'> = {
  id: 'missingDataBands',
  beforeDatasetsDraw(chart) {
    const bands = missingBands.value
    if (!bands.length) return
    const { ctx, chartArea, scales } = chart
    const x = scales.x!
    const fill = isDark.value ? 'rgba(232,223,204,0.04)' : 'rgba(40,35,29,0.05)'
    const text = isDark.value ? 'rgba(232,223,204,0.5)' : 'rgba(40,35,29,0.55)'

    ctx.save()
    for (const band of bands) {
      const left = Math.max(chartArea.left, x.getPixelForValue(band.from))
      const right = Math.min(chartArea.right, x.getPixelForValue(band.to))
      if (right <= left) continue
      ctx.fillStyle = fill
      ctx.fillRect(left, chartArea.top, right - left, chartArea.bottom - chartArea.top)
      if (right - left > 96) {
        ctx.fillStyle = text
        ctx.font = `11px ${ChartJS.defaults.font.family}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(band.leading ? t('chart.noDataYet') : t('chart.noData'), (left + right) / 2, chartArea.top + 12)
      }
    }
    ctx.restore()
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '')
  if (normalized.length !== 6) return hex
  const r = Number.parseInt(normalized.slice(0, 2), 16)
  const g = Number.parseInt(normalized.slice(2, 4), 16)
  const b = Number.parseInt(normalized.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function isFinitePositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

const historyOverlayPlugin: Plugin<'line'> = {
  id: 'historyOhlcOverlay',
  beforeDatasetsDraw(chart) {
    const timeline = historyTimeline.value
    if (!timeline || props.mode !== 'history') return
    const { ctx, chartArea, scales } = chart
    const x = scales.x
    const y = scales.y
    if (!x || !y || !timeline.buckets.length) return

    ctx.save()
    ctx.beginPath()
    ctx.rect(chartArea.left, chartArea.top, chartArea.right - chartArea.left, chartArea.bottom - chartArea.top)
    ctx.clip()

    if (props.chartType === 'candles') {
      const up = isDark.value ? '#5db59a' : '#2f7d68'
      const down = isDark.value ? '#e5765a' : '#b23e21'
      for (const bucket of timeline.buckets) {
        const left = x.getPixelForValue(bucket.start)
        const right = x.getPixelForValue(bucket.end)
        if (right < chartArea.left || left > chartArea.right) continue
        const xCenter = x.getPixelForValue(bucket.center)
        const bodyWidth = Math.max(1, Math.min(18, (right - left) * 0.7))
        timeline.pointMaps.forEach((map, seriesIndex) => {
          const candle = candleMaps.value[seriesIndex]?.get(bucket.start)
          if (!candle) return
          const { o: open, h: high, l: low, c: close } = candle
          if (![open, high, low, close].every(isFinitePositiveNumber)) return
          const coverage = coverageFor(bucket.start, bucket.end, map.get(bucket.start))
          const color = close >= open ? up : down
          ctx.globalAlpha = coverage?.partial ? 0.4 : 1
          ctx.strokeStyle = color
          ctx.fillStyle = color
          ctx.lineWidth = 1
          ctx.setLineDash(coverage?.partial ? [2, 2] : [])
          ctx.beginPath()
          ctx.moveTo(xCenter, y.getPixelForValue(high))
          ctx.lineTo(xCenter, y.getPixelForValue(low))
          ctx.stroke()
          ctx.setLineDash([])
          const yOpen = y.getPixelForValue(open)
          const yClose = y.getPixelForValue(close)
          const top = Math.min(yOpen, yClose)
          const height = Math.max(1, Math.abs(yClose - yOpen))
          if (coverage?.forming) {
            ctx.fillStyle = isDark.value ? '#1a1612' : '#f7f2e8'
            ctx.fillRect(xCenter - bodyWidth / 2, top, bodyWidth, height)
            ctx.strokeRect(xCenter - bodyWidth / 2 + 0.5, top + 0.5, Math.max(0, bodyWidth - 1), Math.max(0, height - 1))
          } else {
            ctx.fillRect(xCenter - bodyWidth / 2, top, bodyWidth, height)
          }
        })
      }
      ctx.globalAlpha = 1
    } else {
      timeline.pointMaps.forEach((map, seriesIndex) => {
        const s = props.series[seriesIndex]
        if (!s) return
        ctx.fillStyle = hexToRgba(colorFor(s.id, seriesIndex), isDark.value ? 0.16 : 0.12)
        for (const bucket of timeline.buckets) {
          const p = map.get(bucket.start)
          if (!p || p.h === undefined || p.l === undefined) continue
          if (!Number.isFinite(p.h) || !Number.isFinite(p.l) || p.h <= p.l) continue
          if (!percentMode.value && p.l <= 0) continue
          const left = x.getPixelForValue(bucket.start)
          const right = x.getPixelForValue(bucket.end)
          const width = Math.max(1, (right - left) * 0.9)
          const xCenter = x.getPixelForValue(bucket.center)
          const yHigh = y.getPixelForValue(p.h)
          const yLow = y.getPixelForValue(p.l)
          ctx.fillRect(xCenter - width / 2, yHigh, width, yLow - yHigh)
        }
      })
    }

    ctx.restore()
  }
}

const visibleRange = computed<ViewWindow | null>(() => props.view ?? xBounds.value)

const candleBounds = computed<{ min: number, max: number } | null>(() => {
  const timeline = historyTimeline.value
  if (!timeline || props.chartType !== 'candles') return null
  const visible = visibleRange.value
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const map of candleMaps.value) {
    for (const candle of map.values()) {
      const end = nextBucketStart(candle.t, timeline.interval)
      if (visible && (end < visible.min || candle.t > visible.max)) continue
      for (const value of [candle.h, candle.l]) {
        if (!isFinitePositiveNumber(value)) continue
        min = Math.min(min, value)
        max = Math.max(max, value)
      }
    }
  }
  for (const band of bollingerPoints.value) {
    if (visible && (band.t > visible.max || nextBucketStart(band.t, timeline.interval) < visible.min)) continue
    if (isFinitePositiveNumber(band.upper)) max = Math.max(max, band.upper)
    if (isFinitePositiveNumber(band.lower)) min = Math.min(min, band.lower)
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null
  if (props.logScale) {
    const pad = Math.max(min * 0.02, 1e-9)
    return { min: Math.max(1e-9, min - pad), max: max + pad }
  }
  const pad = max === min ? max * 0.05 : (max - min) * 0.05
  return { min: Math.max(0, min - pad), max: max + pad }
})

function bucketAt(dataIndex: number): Bucket | undefined {
  return historyTimeline.value?.buckets[dataIndex]
}

function pointAt(datasetIndex: number, dataIndex: number): CurrencyPoint | undefined {
  const bucket = bucketAt(dataIndex)
  if (!bucket) return undefined
  return historyTimeline.value?.pointMaps[datasetIndex]?.get(bucket.start)
}

function candleAt(datasetIndex: number, dataIndex: number): Candle | undefined {
  const bucket = bucketAt(dataIndex)
  if (!bucket) return undefined
  return candleMaps.value[datasetIndex]?.get(bucket.start)
}

/** Price behind a point of the percent view. */
function absoluteAt(datasetIndex: number, dataIndex: number): number | null {
  const series = props.series[datasetIndex]
  if (!series) return null
  if (props.mode !== 'history') {
    return series.sparkline[dataIndex - (sparklineTimestamps.value.length - series.sparkline.length)] ?? null
  }
  const start = bucketAt(dataIndex)?.start
  return series.history.find(point => point.t === start)?.v ?? null
}

function coverageLine(datasetIndex: number, dataIndex: number): string | null {
  const bucket = bucketAt(dataIndex)
  if (!bucket) return null
  const coverage = coverageFor(bucket.start, bucket.end, pointAt(datasetIndex, dataIndex))
  if (!coverage) return null
  const params = { count: coverage.snapshots, expected: coverage.expected }
  if (coverage.forming) return t('chart.tooltipForming', params)
  if (coverage.partial) return t('chart.tooltipPartial', params)
  return null
}

/** Extra tooltip lines: incomplete interval, snapshots calculated from GGG exchange hours. */
function noteLines(datasetIndex: number, dataIndex: number): string[] {
  const point = pointAt(datasetIndex, dataIndex)
  const calculated = point?.g
    ? t('chart.tooltipCalculated', { count: point.g, total: point.n ?? 1 })
    : null
  return [coverageLine(datasetIndex, dataIndex), calculated].filter((line): line is string => line !== null)
}

const minZoomRange = computed(() => {
  const snapshotMs = (props.snapshotIntervalMinutes ?? DEFAULT_SNAPSHOT_INTERVAL_MINUTES) * 60 * 1000
  return Math.max(6 * snapshotMs, 6 * 60 * 60 * 1000)
})

const chartOptions = computed<ChartOptions<'line'>>(() => {
  const grid = isDark.value ? 'rgba(232,223,204,0.07)' : 'rgba(40,35,29,0.08)'
  const tick = isDark.value ? '#ada18d' : '#584f42'
  const zeroLine = isDark.value ? 'rgba(232,223,204,0.35)' : 'rgba(40,35,29,0.4)'
  const bounds = candleBounds.value
  const full = xBounds.value
  const visible = visibleRange.value
  const seriesCount = props.series.length
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 150 },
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
          color: tick,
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
      zoom: {
        pan: {
          enabled: true,
          mode: 'x',
          modifierKey: 'shift',
          onPanComplete: ({ chart }) => scheduleViewSync(chart)
        },
        limits: full
          ? { x: { min: full.min, max: full.max, minRange: Math.min(minZoomRange.value, full.max - full.min) } }
          : {},
        zoom: {
          mode: 'x',
          wheel: { enabled: true, modifierKey: zoomModifier, speed: 0.15 },
          pinch: { enabled: true },
          drag: {
            enabled: true,
            threshold: 4,
            backgroundColor: 'rgba(195,147,64,0.14)',
            borderColor: 'rgba(195,147,64,0.7)',
            borderWidth: 1
          },
          onZoomComplete: ({ chart }) => scheduleViewSync(chart)
        }
      },
      tooltip: {
        backgroundColor: isDark.value ? '#100d0b' : '#17130f',
        titleColor: '#f4eddf',
        bodyColor: '#e2d9c6',
        borderColor: '#c39340',
        borderWidth: 1,
        cornerRadius: 2,
        padding: 10,
        boxPadding: 4,
        filter: item => item.parsed.y !== null && item.parsed.y !== undefined,
        itemSort: (a, b) => (b.parsed.y ?? Number.NEGATIVE_INFINITY) - (a.parsed.y ?? Number.NEGATIVE_INFINITY),
        callbacks: {
          title: (items) => {
            const item = items[0]
            if (!item) return ''
            if (props.mode !== 'history') {
              const ts = item.parsed.x
              return typeof ts === 'number' ? relativeLabel(new Date(ts).toISOString(), locale.value) : ''
            }
            const bucket = bucketAt(item.dataIndex)
            return bucket ? formatBucketRange(bucket.start, bucket.end, props.interval ?? null, locale.value) : ''
          },
          label: (item) => {
            const y = item.parsed.y
            if (percentMode.value) {
              const price = absoluteAt(item.datasetIndex, item.dataIndex)
              const line = t('chart.tooltipSeriesPercent', {
                series: item.dataset.label,
                change: formatChange(y ?? undefined),
                value: formatChartNumber(price),
                unit: props.invertRate ? item.dataset.label : props.targetName
              })
              return props.mode === 'history' ? [line, ...noteLines(item.datasetIndex, item.dataIndex)] : line
            }
            const val = (y === null || y === undefined) ? '—' : formatChartNumber(y)
            if (item.datasetIndex >= seriesCount) return ` ${item.dataset.label}: ${val}`
            const unit = props.invertRate ? item.dataset.label : props.targetName
            const main = props.invertRate
              ? t('chart.tooltipSeriesInverted', { series: item.dataset.label, value: val, unit, amount: formatTargetAmount(props.targetAmount ?? 1), target: props.targetName })
              : t('chart.tooltipSeriesTarget', { series: item.dataset.label, value: val, target: props.targetName })
            if (props.mode !== 'history') return main
            const withNotes = (lines: string[]) => [...lines, ...noteLines(item.datasetIndex, item.dataIndex)]
            if (props.chartType === 'candles') {
              const candle = candleAt(item.datasetIndex, item.dataIndex)
              if (!candle) return main
              return withNotes([
                t('chart.tooltipOpen', { value: formatChartNumber(candle.o) }),
                t('chart.tooltipHigh', { value: formatChartNumber(candle.h) }),
                t('chart.tooltipLow', { value: formatChartNumber(candle.l) }),
                t('chart.tooltipClose', { value: formatChartNumber(candle.c) })
              ])
            }
            const point = pointAt(item.datasetIndex, item.dataIndex)
            if (!point || point.o === undefined || point.h === undefined || point.l === undefined) return withNotes([main])
            return withNotes([
              main,
              t('chart.tooltipOhlc', {
                open: formatChartNumber(point.o),
                high: formatChartNumber(point.h),
                low: formatChartNumber(point.l),
                close: formatChartNumber(point.v)
              })
            ])
          }
        }
      }
    },
    scales: {
      x: {
        type: 'linear',
        min: visible?.min,
        max: visible?.max,
        offset: false,
        grid: { color: grid },
        afterBuildTicks: (scale) => {
          scale.ticks = timeTicks(scale.min, scale.max).map(value => ({ value }))
        },
        ticks: {
          color: tick,
          maxRotation: 0,
          autoSkip: true,
          callback(value) {
            return formatTimeTick(Number(value), tickStepIsSubDay(this.min, this.max), locale.value)
          }
        }
      },
      y: {
        type: logAxis.value ? 'logarithmic' : 'linear',
        min: bounds?.min,
        max: bounds?.max,
        grid: { color: ctx => percentMode.value && ctx.tick?.value === 0 ? zeroLine : grid },
        afterFit: (scale) => {
          scale.width = CHART_Y_AXIS_WIDTH
        },
        ticks: {
          color: tick,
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
          color: tick,
          font: { size: 11 }
        }
      }
    }
  }
})
</script>

<template>
  <div
    class="h-[320px] sm:h-[420px] w-full"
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
    <Line
      v-else
      ref="chartRef"
      :data="chartData"
      :options="chartOptions"
      :plugins="[missingDataPlugin, historyOverlayPlugin]"
    />
  </div>
</template>
