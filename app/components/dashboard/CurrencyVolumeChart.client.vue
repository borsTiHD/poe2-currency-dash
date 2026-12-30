<script setup lang="ts">
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS,
  LinearScale,
  BarController,
  BarElement,
  Tooltip,
  Legend,
  type ChartData,
  type ChartOptions
} from 'chart.js'
import type { CurrencySeries } from '~~/shared/types/poe'
import { TRADE_TOTAL_MATCHES_CAP } from '~~/shared/types/constants'
import { formatCompact } from '~/utils/rates'
import type { ChartTooltipContent, ChartTooltipRow } from '~/utils/chartTooltip'
import { compareText } from '~/utils/sort'
import { seriesColor } from '~/utils/seriesColors'
import {
  CHART_Y_AXIS_WIDTH,
  bucketGrid,
  formatBucketRange,
  formatTimeTick,
  nextBucketStart,
  tickStepIsSubDay,
  timeTicks,
  type ChartInterval
} from '~/utils/chartInterval'

ChartJS.register(LinearScale, BarController, BarElement, Tooltip, Legend)

type ViewWindow = { min: number, max: number }

const props = defineProps<{
  series: CurrencySeries[]
  interval: ChartInterval | null
  window: ViewWindow | null
  view?: ViewWindow | null
  volumeUnit?: string | null
  listings?: boolean
  loading?: boolean
}>()

const { t, locale } = useI18n()
const { hovered, clearTooltip, tooltipOptions } = useChartTooltip()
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

const buckets = computed<Array<{ start: number, end: number, center: number }>>(() => {
  const window = props.window
  const interval = props.interval
  if (!window || !interval) return []
  return bucketGrid(window.min, window.max - 1, interval).map((start) => {
    const end = nextBucketStart(start, interval)
    return { start, end, center: start + (end - start) / 2 }
  })
})

const hasVolumeData = computed(() => props.series.some(s => s.volumeHistory.length > 0))

const chartData = computed<ChartData<'bar', Array<{ x: number, y: number | null }>>>(() => {
  const list = buckets.value
  return {
    datasets: props.series.map((s, i) => {
      const byT = new Map(s.volumeHistory.map(p => [p.t, p.v]))
      const color = colorFor(s.id, i)
      return {
        label: s.name,
        data: list.map(b => ({ x: b.center, y: byT.get(b.start) ?? null })),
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

const axisTitle = computed(() => props.listings
  ? t('chart.listingsAxis')
  : props.volumeUnit
    ? t('chart.volumeAxisUnit', { unit: props.volumeUnit })
    : t('chart.volumeAxis'))

function formatAmount(value: number): string {
  return props.listings && value >= TRADE_TOTAL_MATCHES_CAP ? `≥${formatCompact(value)}` : formatCompact(value)
}

const tooltipContent = computed<ChartTooltipContent | null>(() => {
  const state = hovered.value
  const first = state?.items[0]
  if (!state || !first) return null
  const bucket = buckets.value[first.dataIndex]
  const rows = state.items.flatMap((item): ChartTooltipRow[] => {
    const series = props.series[item.datasetIndex]
    if (!series) return []
    return [{
      key: series.id,
      label: series.name,
      image: series.image,
      color: colorFor(series.id, item.datasetIndex),
      value: formatAmount(item.y)
    }]
  })
  return {
    title: bucket ? formatBucketRange(bucket.start, bucket.end, props.interval, locale.value) : '',
    subtitle: axisTitle.value,
    rows,
    focusKey: props.series[state.nearest]?.id,
    highlightKey: rows.some(row => row.key === highlightedId.value) ? highlightedId.value ?? undefined : undefined
  }
})

const chartOptions = computed<ChartOptions<'bar'>>(() => {
  const grid = isDark.value ? 'rgba(232,223,204,0.07)' : 'rgba(40,35,29,0.08)'
  const tick = isDark.value ? '#ada18d' : '#584f42'
  const visible = props.view ?? props.window
  const stacked = !props.listings
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 150 },
    transitions: { active: { animation: { duration: 0 } } },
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
      tooltip: tooltipOptions
    },
    scales: {
      x: {
        type: 'linear',
        stacked,
        min: visible?.min,
        max: visible?.max,
        offset: false,
        grid: { color: grid, offset: false },
        afterBuildTicks: (scale) => {
          scale.ticks = timeTicks(scale.min, scale.max).map(value => ({ value }))
        },
        ticks: {
          color: tick,
          maxRotation: 0,
          callback(value) {
            return formatTimeTick(Number(value), tickStepIsSubDay(this.min, this.max), locale.value)
          }
        }
      },
      y: {
        stacked,
        beginAtZero: true,
        grid: { color: grid },
        afterFit: (scale) => {
          scale.width = CHART_Y_AXIS_WIDTH
        },
        ticks: {
          color: tick,
          callback: value => formatCompact(Number(value))
        },
        title: {
          display: true,
          text: axisTitle.value,
          color: tick,
          font: { size: 11 }
        }
      }
    }
  }
})
</script>

<template>
  <div class="relative h-[180px] sm:h-[220px] w-full">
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
    <template v-else>
      <Bar
        :data="chartData"
        :options="chartOptions"
      />
      <DashboardChartTooltip
        :anchor="hovered?.anchor"
        :content="tooltipContent"
        @gone="clearTooltip"
      />
    </template>
  </div>
</template>
