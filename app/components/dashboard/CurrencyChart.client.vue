<script setup lang="ts">
import { Line } from 'vue-chartjs'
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
  type ChartOptions
} from 'chart.js'
import type { CurrencySeries } from '~~/shared/types/poe'
import { formatChartNumber, historyLabels, relativeLabel, sparklineLabels } from '~/utils/rates'

ChartJS.register(CategoryScale, LinearScale, LogarithmicScale, PointElement, LineElement, Tooltip, Legend, Filler)

const props = defineProps<{
  series: CurrencySeries[]
  mode: '7d' | 'history'
  targetName: string
  displayUnit: string
  invertRate: boolean
  logScale: boolean
  sparklineWindowHours?: number
  loading?: boolean
}>()

const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')

// Deterministic palette with enough contrast on both themes.
const PALETTE = [
  '#22c55e', '#60a5fa', '#f59e0b', '#f472b6', '#a78bfa',
  '#2dd4bf', '#fb7185', '#38bdf8', '#facc15', '#c084fc',
  '#34d399', '#fb923c'
]

function colorFor(id: string, index: number): string {
  // stable color by index in current selection
  return PALETTE[index % PALETTE.length] ?? '#22c55e'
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

const chartData = computed<ChartData<'line'>>(() => {
  // depend on async icon loads so chart re-renders when icons become available
  void iconTick.value
  if (props.mode === 'history') {
    // Merge timestamps across series for a shared x axis.
    const tsSet = new Set<number>()
    for (const s of props.series) for (const p of s.history) tsSet.add(p.t)
    const timestamps = Array.from(tsSet).sort((a, b) => a - b)
    const labels = historyLabels(timestamps.map(t => ({ t, v: 0 })))

    return {
      labels,
      datasets: props.series.map((s, i) => {
        const byT = new Map(s.history.map(p => [p.t, p.v]))
        const c = colorFor(s.id, i)
        const icon = pointStyleFor(s.image)
        return {
          label: s.name,
          data: timestamps.map(t => byT.has(t) ? (byT.get(t) as number) : null),
          borderColor: c,
          backgroundColor: c,
          pointRadius: 0,
          pointHoverRadius: 4,
          pointStyle: icon,
          borderWidth: 2,
          tension: 0.25,
          spanGaps: true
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
      return {
        label: s.name,
        data,
        borderColor: c,
        backgroundColor: c,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointStyle: icon,
        borderWidth: 2,
        tension: 0.25,
        spanGaps: true
      }
    })
  }
})

const chartOptions = computed<ChartOptions<'line'>>(() => {
  const grid = isDark.value ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'
  const tick = isDark.value ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.55)'
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 150 },
    plugins: {
      legend: {
        display: true,
        position: 'bottom',
        labels: {
          color: tick,
          boxWidth: 10,
          boxHeight: 10,
          usePointStyle: true,
          pointStyle: 'circle',
          padding: 14,
          font: { size: 11 }
        }
      },
      tooltip: {
        callbacks: {
          title: (items) => {
            const raw = items[0]?.label
            return raw ? relativeLabel(raw) : ''
          },
          label: (item) => {
            const y = item.parsed.y
            const val = (y === null || y === undefined) ? '—' : formatChartNumber(y)
            const unit = props.invertRate ? item.dataset.label : props.targetName
            return props.invertRate
              ? ` ${item.dataset.label}: ${val} ${unit} per 1 ${props.targetName}`
              : ` ${item.dataset.label}: ${val} ${props.targetName}`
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
            return d.toLocaleDateString(undefined, { month: 'short', day: '2-digit' })
          }
        }
      },
      y: {
        type: props.logScale ? 'logarithmic' : 'linear',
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
          text: props.invertRate ? `Selected per 1 ${props.targetName}` : `Price in ${props.targetName}`,
          color: tick,
          font: { size: 11 }
        }
      }
    }
  }
})
</script>

<template>
  <div class="h-[320px] sm:h-[420px] w-full">
    <div
      v-if="loading"
      class="h-full w-full flex items-center justify-center"
    >
      <div class="flex items-center gap-2 text-sm text-muted">
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin"
        />
        Loading chart…
      </div>
    </div>
    <div
      v-else-if="series.length === 0"
      class="h-full w-full flex items-center justify-center"
    >
      <p class="text-sm text-muted">
        Select at least one currency to display.
      </p>
    </div>
    <Line
      v-else
      :data="chartData"
      :options="chartOptions"
    />
  </div>
</template>
