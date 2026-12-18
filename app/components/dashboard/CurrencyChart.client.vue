<script setup lang="ts">
import { Line } from 'vue-chartjs'
import zoomPlugin, { isZoomedOrPanned } from 'chartjs-plugin-zoom'
import {
  Chart as ChartJS,
  CategoryScale,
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
import { DEFAULT_SNAPSHOT_INTERVAL_MINUTES, snapshotBucket, snapshotBucketMs } from '~~/shared/types/constants'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { formatChartNumber, historyLabels, rangeToMs, relativeLabel, sparklineLabels } from '~/utils/rates'
import { compareText } from '~/utils/sort'
import { seriesColor } from '~/utils/seriesColors'
import { buildCandles, type Candle } from '~/utils/candles'

ChartJS.register(CategoryScale, LinearScale, LogarithmicScale, PointElement, LineElement, Tooltip, Legend, Filler, zoomPlugin)
ChartJS.defaults.font.family = '\'Archivo\', ui-sans-serif, system-ui, sans-serif'

const { t, locale } = useI18n()
const props = defineProps<{
  series: CurrencySeries[]
  mode: '7d' | 'history'
  range: RangeMode
  targetName: string
  displayUnit: string
  invertRate: boolean
  logScale: boolean
  sparklineWindowHours?: number
  snapshotIntervalMinutes?: number
  resolutionMinutes?: number | null
  chartType?: 'line' | 'candles'
  loading?: boolean
  loadingLabel?: string
}>()

const emit = defineEmits<{ 'zoom-change': [zoomed: boolean] }>()

const chartRef = ref<{ chart?: Chart<'line'> } | null>(null)
const { highlightedId, highlight } = useHighlightedCurrency()
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')
// chartjs-plugin-zoom accepts a single modifier key, so map it per platform.
const zoomModifier = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? navigator.userAgent)
  ? 'meta'
  : 'ctrl'

let lastZoomed = false

function syncZoomState(chart: Chart) {
  const zoomed = isZoomedOrPanned(chart)
  if (zoomed === lastZoomed) return
  lastZoomed = zoomed
  emit('zoom-change', zoomed)
}

function resetZoom() {
  lastZoomed = false
  emit('zoom-change', false)
  const chart = chartRef.value?.chart
  if (chart) chart.resetZoom()
}

// A zoomed index range is meaningless on a different axis, so reset it
// whenever the time range or chart mode changes.
watch([() => props.range, () => props.mode], () => nextTick(resetZoom))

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

function pointStyleFor(url: string | undefined): HTMLCanvasElement | 'circle' {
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

const bucketMs = computed(() => snapshotBucketMs(
  props.resolutionMinutes ?? props.snapshotIntervalMinutes ?? DEFAULT_SNAPSHOT_INTERVAL_MINUTES
))

// Fixed snapshot range (24h/3d/30d/90d): the x axis always spans the full
// selected window on the configured snapshot grid, even if snapshots are missing.
const historyWindow = computed<{ start: number, end: number } | null>(() => {
  if (props.mode !== 'history' || props.range === '7d') return null
  const ms = rangeToMs(props.range)
  if (ms === null) return null
  const step = bucketMs.value
  const end = snapshotBucket(Date.now(), step)
  return { start: snapshotBucket(end - ms, step), end }
})

interface HistoryTimeline {
  timestamps: number[]
  window: { start: number, end: number } | null
  pointMaps: Array<Map<number, CurrencyPoint>>
}

const historyTimeline = computed<HistoryTimeline | null>(() => {
  if (props.mode !== 'history') return null
  const window = historyWindow.value
  let timestamps: number[]
  if (window) {
    timestamps = []
    const step = bucketMs.value
    for (let t = window.start; t <= window.end; t += step) timestamps.push(t)
  } else {
    // "All collected": merge actual timestamps across series for a shared x axis.
    const tsSet = new Set<number>()
    for (const s of props.series) for (const p of s.history) tsSet.add(p.t)
    timestamps = Array.from(tsSet).sort((a, b) => a - b)
  }
  const pointMaps = props.series.map(s => new Map(s.history.map(p => [p.t, p])))
  return { timestamps, window, pointMaps }
})

const candleMaps = computed<Array<Map<number, Candle>>>(() => {
  if (props.mode !== 'history' || props.chartType !== 'candles') return []
  const maxGap = bucketMs.value * 2
  return props.series.map(s => buildCandles(s.history, maxGap))
})

function isolatedPointRadius(data: Array<number | null>) {
  return (ctx: { dataIndex: number }) => {
    const i = ctx.dataIndex
    const missing = (v: number | null | undefined) => v === null || v === undefined
    if (missing(data[i])) return 0
    return missing(data[i - 1]) && missing(data[i + 1]) ? 4 : 0
  }
}

const chartData = computed<ChartData<'line'>>(() => {
  // depend on async icon loads so chart re-renders when icons become available
  void iconTick.value
  if (props.mode === 'history') {
    const timeline = historyTimeline.value
    if (!timeline) return { labels: [], datasets: [] }
    const { timestamps, window, pointMaps } = timeline
    const labels = historyLabels(timestamps.map(t => ({ t, v: 0 })))
    const isCandles = props.chartType === 'candles'

    return {
      labels,
      datasets: props.series.map((s, i) => {
        const byT = pointMaps[i] ?? new Map<number, CurrencyPoint>()
        const c = colorFor(s.id, i)
        const data = timestamps.map((t) => {
          const p = byT.get(t)
          return p ? p.v : null
        })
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
        const icon = pointStyleFor(s.image)
        const emphasis = seriesEmphasis(s.id, c)
        return {
          label: s.name,
          data,
          borderColor: emphasis.color,
          backgroundColor: c,
          pointRadius: window ? isolatedPointRadius(data) : 0,
          pointHoverRadius: 4,
          pointStyle: icon,
          borderWidth: emphasis.width,
          tension: props.resolutionMinutes ? 0.15 : 0.25,
          spanGaps: !window
        }
      })
    }
  }

  // 7d sparkline mode: use the longest sparkline as the label base.
  const maxLen = Math.max(0, ...props.series.map(s => s.sparkline.length))
  const base = Array.from({ length: maxLen }, () => null as number | null)
  const labels = sparklineLabels(base, props.sparklineWindowHours ?? 168)

  return {
    labels,
    datasets: props.series.map((s, i) => {
      const c = colorFor(s.id, i)
      // pad to maxLen on the left so shorter sparklines align to the end (most recent)
      const pad = Math.max(0, maxLen - s.sparkline.length)
      const data = [...Array.from({ length: pad }, () => null), ...s.sparkline]
      const icon = pointStyleFor(s.image)
      const emphasis = seriesEmphasis(s.id, c)
      return {
        label: s.name,
        data,
        borderColor: emphasis.color,
        backgroundColor: c,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointStyle: icon,
        borderWidth: emphasis.width,
        tension: 0.25,
        spanGaps: true
      }
    })
  }
})

const missingBands = computed<Array<{ from: number, to: number }>>(() => {
  if (!historyWindow.value) return []
  const datasets = chartData.value.datasets as Array<{ data?: Array<number | null> }>
  const length = (chartData.value.labels ?? []).length
  const bands: Array<{ from: number, to: number }> = []
  let start = -1
  for (let i = 0; i < length; i++) {
    const has = datasets.some(ds => ds.data?.[i] !== null && ds.data?.[i] !== undefined)
    if (!has && start === -1) start = i
    if (has && start !== -1) {
      bands.push({ from: start, to: i - 1 })
      start = -1
    }
  }
  if (start !== -1) bands.push({ from: start, to: length - 1 })
  return bands
})

const missingDataPlugin: Plugin<'line'> = {
  id: 'missingDataBands',
  beforeDatasetsDraw(chart) {
    syncZoomState(chart)
    const bands = missingBands.value
    if (!bands.length) return
    const { ctx, chartArea, scales } = chart
    const x = scales.x!
    const labels = chart.data.labels ?? []
    const step = labels.length > 1 ? x.getPixelForValue(1) - x.getPixelForValue(0) : chartArea.right - chartArea.left
    const fill = isDark.value ? 'rgba(232,223,204,0.04)' : 'rgba(40,35,29,0.05)'
    const text = isDark.value ? 'rgba(232,223,204,0.5)' : 'rgba(40,35,29,0.55)'

    ctx.save()
    for (const band of bands) {
      const left = Math.max(chartArea.left, x.getPixelForValue(band.from) - step / 2)
      const right = Math.min(chartArea.right, x.getPixelForValue(band.to) + step / 2)
      if (right <= left) continue
      ctx.fillStyle = fill
      ctx.fillRect(left, chartArea.top, right - left, chartArea.bottom - chartArea.top)
      if (right - left > 96) {
        ctx.fillStyle = text
        ctx.font = `11px ${ChartJS.defaults.font.family}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(band.from === 0 ? t('chart.noDataYet') : t('chart.noData'), (left + right) / 2, chartArea.top + 12)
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
    if (!x || !y || !timeline.timestamps.length) return
    const step = timeline.timestamps.length > 1
      ? x.getPixelForValue(1) - x.getPixelForValue(0)
      : chartArea.right - chartArea.left

    ctx.save()
    ctx.beginPath()
    ctx.rect(chartArea.left, chartArea.top, chartArea.right - chartArea.left, chartArea.bottom - chartArea.top)
    ctx.clip()

    if (props.chartType === 'candles') {
      const bodyWidth = Math.max(1, Math.min(12, Math.abs(step) * 0.6))
      const up = isDark.value ? '#5db59a' : '#2f7d68'
      const down = isDark.value ? '#e5765a' : '#b23e21'
      timeline.timestamps.forEach((t, index) => {
        const xCenter = x.getPixelForValue(index)
        for (const map of candleMaps.value) {
          const candle = map.get(t)
          if (!candle) continue
          const { o: open, h: high, l: low, c: close } = candle
          if (![open, high, low, close].every(isFinitePositiveNumber)) continue
          const color = close >= open ? up : down
          ctx.strokeStyle = color
          ctx.fillStyle = color
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(xCenter, y.getPixelForValue(high))
          ctx.lineTo(xCenter, y.getPixelForValue(low))
          ctx.stroke()
          const yOpen = y.getPixelForValue(open)
          const yClose = y.getPixelForValue(close)
          const top = Math.min(yOpen, yClose)
          const height = Math.max(1, Math.abs(yClose - yOpen))
          ctx.fillRect(xCenter - bodyWidth / 2, top, bodyWidth, height)
        }
      })
    } else {
      const bandWidth = Math.max(1, Math.abs(step) * 0.9)
      timeline.pointMaps.forEach((map, seriesIndex) => {
        const s = props.series[seriesIndex]
        if (!s) return
        ctx.fillStyle = hexToRgba(colorFor(s.id, seriesIndex), isDark.value ? 0.16 : 0.12)
        timeline.timestamps.forEach((t, index) => {
          const p = map.get(t)
          if (!p || p.h === undefined || p.l === undefined) return
          if (!isFinitePositiveNumber(p.h) || !isFinitePositiveNumber(p.l) || p.h <= p.l) return
          const xCenter = x.getPixelForValue(index)
          const yHigh = y.getPixelForValue(p.h)
          const yLow = y.getPixelForValue(p.l)
          ctx.fillRect(xCenter - bandWidth / 2, yHigh, bandWidth, yLow - yHigh)
        })
      })
    }

    ctx.restore()
  }
}

const candleBounds = computed<{ min: number, max: number } | null>(() => {
  if (props.mode !== 'history' || props.chartType !== 'candles') return null
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const map of candleMaps.value) {
    for (const p of map.values()) {
      for (const value of [p.h, p.l]) {
        if (!isFinitePositiveNumber(value)) continue
        min = Math.min(min, value)
        max = Math.max(max, value)
      }
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null
  if (props.logScale) {
    const pad = Math.max(min * 0.02, 1e-9)
    return { min: Math.max(1e-9, min - pad), max: max + pad }
  }
  const pad = max === min ? max * 0.05 : (max - min) * 0.05
  return { min: Math.max(0, min - pad), max: max + pad }
})

function pointAt(datasetIndex: number, dataIndex: number): CurrencyPoint | undefined {
  const timeline = historyTimeline.value
  if (!timeline) return undefined
  const t = timeline.timestamps[dataIndex]
  if (t === undefined) return undefined
  return timeline.pointMaps[datasetIndex]?.get(t)
}

function candleAt(datasetIndex: number, dataIndex: number): Candle | undefined {
  const t = historyTimeline.value?.timestamps[dataIndex]
  if (t === undefined) return undefined
  return candleMaps.value[datasetIndex]?.get(t)
}

const chartOptions = computed<ChartOptions<'line'>>(() => {
  const grid = isDark.value ? 'rgba(232,223,204,0.07)' : 'rgba(40,35,29,0.08)'
  const tick = isDark.value ? '#ada18d' : '#584f42'
  const window = historyWindow.value
  const hourTicks = window !== null && (window.end - window.start) <= 48 * 60 * 60 * 1000
  const bounds = candleBounds.value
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
          const id = item.datasetIndex !== undefined ? props.series[item.datasetIndex]?.id : undefined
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
          sort: (a, b) => compareText(a.text, b.text)
        }
      },
      zoom: {
        pan: {
          enabled: true,
          mode: 'x',
          modifierKey: 'shift',
          onPanComplete: ({ chart }) => syncZoomState(chart)
        },
        limits: { x: { min: 'original', max: 'original', minRange: 2 } },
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
          onZoomComplete: ({ chart }) => syncZoomState(chart)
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
            const raw = items[0]?.label
            return raw ? relativeLabel(raw, locale.value) : ''
          },
          label: (item) => {
            const y = item.parsed.y
            const val = (y === null || y === undefined) ? '—' : formatChartNumber(y)
            const unit = props.invertRate ? item.dataset.label : props.targetName
            const main = props.invertRate
              ? t('chart.tooltipSeriesInverted', { series: item.dataset.label, value: val, unit, target: props.targetName })
              : t('chart.tooltipSeriesTarget', { series: item.dataset.label, value: val, target: props.targetName })
            if (props.mode !== 'history') return main
            if (props.chartType === 'candles') {
              const candle = candleAt(item.datasetIndex, item.dataIndex)
              if (!candle) return main
              return [
                t('chart.tooltipOpen', { value: formatChartNumber(candle.o) }),
                t('chart.tooltipHigh', { value: formatChartNumber(candle.h) }),
                t('chart.tooltipLow', { value: formatChartNumber(candle.l) }),
                t('chart.tooltipClose', { value: formatChartNumber(candle.c) })
              ]
            }
            const point = pointAt(item.datasetIndex, item.dataIndex)
            if (!point || point.o === undefined || point.h === undefined || point.l === undefined) return main
            return [
              main,
              t('chart.tooltipOhlc', {
                open: formatChartNumber(point.o),
                high: formatChartNumber(point.h),
                low: formatChartNumber(point.l),
                close: formatChartNumber(point.v)
              })
            ]
          }
        }
      }
    },
    scales: {
      x: {
        grid: { color: grid },
        ticks: {
          color: tick,
          maxTicksLimit: 7,
          maxRotation: 0,
          callback: (_value, index) => {
            const labels = (chartData.value.labels ?? []) as string[]
            const raw = labels[index]
            if (!raw) return ''
            const d = new Date(raw)
            if (Number.isNaN(d.getTime())) return ''
            return hourTicks
              ? d.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
              : d.toLocaleDateString(locale.value, { month: 'short', day: '2-digit' })
          }
        }
      },
      y: {
        type: props.logScale ? 'logarithmic' : 'linear',
        min: bounds?.min,
        max: bounds?.max,
        grid: { color: grid },
        ticks: {
          color: tick,
          callback: (tickValue, index, ticks) => {
            // Chart.js may pass formatted strings in some modes; also use tick.label when present.
            const raw = (ticks[index] as { value?: number, label?: string } | undefined)?.value ?? tickValue
            const n = typeof raw === 'number' ? raw : Number(raw)
            return Number.isFinite(n) ? formatChartNumber(n) : String(tickValue)
          }
        },
        title: {
          display: true,
          text: props.invertRate
            ? t('chart.axisValueInverted', { target: props.targetName })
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
