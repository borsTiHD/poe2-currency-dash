<script setup lang="ts">
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarController,
  BarElement,
  Tooltip,
  Legend,
  type ChartData,
  type ChartOptions
} from 'chart.js'
import type { CurrencySeries } from '~~/shared/types/poe'
import { DEFAULT_SNAPSHOT_INTERVAL_MINUTES, TRADE_TOTAL_MATCHES_CAP, snapshotBucket, snapshotBucketMs } from '~~/shared/types/constants'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { formatCompact, rangeToMs, relativeLabel } from '~/utils/rates'
import { compareText } from '~/utils/sort'
import { seriesColor } from '~/utils/seriesColors'

ChartJS.register(CategoryScale, LinearScale, BarController, BarElement, Tooltip, Legend)

const props = defineProps<{
  series: CurrencySeries[]
  range: RangeMode
  snapshotIntervalMinutes?: number
  resolutionMinutes?: number | null
  volumeUnit?: string | null
  listings?: boolean
  loading?: boolean
}>()

const { t, locale } = useI18n()
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')

const { highlightedId } = useHighlightedCurrency()

function colorFor(_id: string, index: number): string {
  return seriesColor(index, isDark.value)
}

function barAlpha(id: string): number {
  const active = highlightedId.value
  if (!active || !props.series.some(s => s.id === active)) return 0.72
  return active === id ? 0.9 : 0.18
}

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '')
  if (normalized.length !== 6) return hex
  const r = Number.parseInt(normalized.slice(0, 2), 16)
  const g = Number.parseInt(normalized.slice(2, 4), 16)
  const b = Number.parseInt(normalized.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const bucketMs = computed(() => snapshotBucketMs(
  props.resolutionMinutes ?? props.snapshotIntervalMinutes ?? DEFAULT_SNAPSHOT_INTERVAL_MINUTES
))

const historyWindow = computed<{ start: number, end: number } | null>(() => {
  if (props.range === '7d' || props.range === 'all') return null
  const ms = rangeToMs(props.range)
  if (ms === null) return null
  const step = bucketMs.value
  const end = snapshotBucket(Date.now(), step)
  return { start: snapshotBucket(end - ms, step), end }
})

const timestamps = computed<number[]>(() => {
  const window = historyWindow.value
  if (window) {
    const out: number[] = []
    const step = bucketMs.value
    for (let t = window.start; t <= window.end; t += step) out.push(t)
    return out
  }
  const set = new Set<number>()
  for (const s of props.series) for (const p of s.volumeHistory) set.add(p.t)
  return Array.from(set).sort((a, b) => a - b)
})

const hasVolumeData = computed(() => props.series.some(s => s.volumeHistory.length > 0))

const chartData = computed<ChartData<'bar'>>(() => {
  const ts = timestamps.value
  return {
    labels: ts.map(t => new Date(t).toISOString()),
    datasets: props.series.map((s, i) => {
      const byT = new Map(s.volumeHistory.map(p => [p.t, p.v]))
      const color = colorFor(s.id, i)
      return {
        label: s.name,
        data: ts.map(t => byT.get(t) ?? null),
        backgroundColor: hexToRgba(color, barAlpha(s.id)),
        borderColor: color,
        borderWidth: 0,
        borderRadius: 1,
        barPercentage: 0.85,
        categoryPercentage: 0.9,
        ...(props.listings ? {} : { stack: 'volume' })
      }
    })
  }
})

const chartOptions = computed<ChartOptions<'bar'>>(() => {
  const grid = isDark.value ? 'rgba(232,223,204,0.07)' : 'rgba(40,35,29,0.08)'
  const tick = isDark.value ? '#ada18d' : '#584f42'
  const window = historyWindow.value
  const hourTicks = window !== null && (window.end - window.start) <= 48 * 60 * 60 * 1000
  const unit = props.volumeUnit ?? t('common.volume')
  const stacked = !props.listings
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
          padding: 14,
          font: { size: 11 },
          sort: (a, b) => compareText(a.text, b.text)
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
            const val = (y === null || y === undefined) ? '—' : formatCompact(y)
            if (props.listings) {
              const value = typeof y === 'number' && y >= TRADE_TOTAL_MATCHES_CAP ? `≥${val}` : val
              return t('chart.listingsTooltip', { series: item.dataset.label, value })
            }
            return t('chart.volumeTooltip', { series: item.dataset.label, value: val, unit })
          }
        }
      }
    },
    scales: {
      x: {
        stacked,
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
        stacked,
        beginAtZero: true,
        grid: { color: grid },
        ticks: {
          color: tick,
          callback: value => formatCompact(Number(value))
        },
        title: {
          display: true,
          text: props.listings
            ? t('chart.listingsAxis')
            : props.volumeUnit
              ? t('chart.volumeAxisUnit', { unit: props.volumeUnit })
              : t('chart.volumeAxis'),
          color: tick,
          font: { size: 11 }
        }
      }
    }
  }
})
</script>

<template>
  <div class="h-[180px] sm:h-[220px] w-full">
    <div
      v-if="loading"
      class="h-full w-full flex items-center justify-center"
    >
      <div class="flex items-center gap-2 text-sm text-muted">
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin"
        />
        {{ listings ? t('chart.listingsLoading') : t('chart.volumeLoading') }}
      </div>
    </div>
    <div
      v-else-if="!hasVolumeData"
      class="h-full w-full flex items-center justify-center px-4"
    >
      <p class="max-w-md text-center text-xs text-muted">
        {{ listings ? t('chart.listingsEmpty') : t('chart.volumeEmpty') }}
      </p>
    </div>
    <Bar
      v-else
      :data="chartData"
      :options="chartOptions"
    />
  </div>
</template>
