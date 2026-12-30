<script setup lang="ts">
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS,
  LinearScale,
  BarController,
  BarElement,
  Tooltip,
  type ChartData,
  type ChartOptions
} from 'chart.js'
import type { CurrencySeries } from '~~/shared/types/poe'
import { periodChanges } from '~/utils/periodChange'
import type { ChartTooltipContent } from '~/utils/chartTooltip'
import {
  CHART_Y_AXIS_WIDTH,
  bucketGrid,
  formatBucketRange,
  formatTimeTick,
  intervalMs,
  nextBucketStart,
  tickStepIsSubDay,
  timeTicks,
  type ChartInterval
} from '~/utils/chartInterval'

ChartJS.register(LinearScale, BarController, BarElement, Tooltip)

type ViewWindow = { min: number, max: number }
type XYPoint = { x: number, y: number | null }

const props = defineProps<{
  series: CurrencySeries | null
  interval: ChartInterval | null
  window: ViewWindow | null
  view?: ViewWindow | null
  loading?: boolean
}>()

const { t, locale } = useI18n()
const { hovered, clearTooltip, tooltipOptions } = useChartTooltip()
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')

const buckets = computed(() => {
  const window = props.window
  const interval = props.interval
  if (!window || !interval) return []
  return bucketGrid(window.min, window.max - 1, interval).map((start) => {
    const end = nextBucketStart(start, interval)
    return { start, end, center: start + (end - start) / 2 }
  })
})

const changes = computed(() => {
  const interval = props.interval
  if (!props.series || !interval) return []
  return periodChanges(props.series.history, intervalMs(interval) * 2)
})

function formatPercent(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toLocaleString(locale.value, { maximumFractionDigits: digits })} %`
}

const barColors = computed(() => isDark.value
  ? { up: '#5db59a', down: '#e5765a' }
  : { up: '#2f7d68', down: '#b23e21' })

const chartData = computed<ChartData<'bar', XYPoint[]>>(() => {
  const byT = new Map(changes.value.map(point => [point.t, point.v]))
  const data = buckets.value.map(b => ({ x: b.center, y: byT.get(b.start) ?? null }))
  const { up, down } = barColors.value
  return {
    datasets: [{
      label: t('chart.changeTitle'),
      data,
      backgroundColor: data.map(point => (point.y ?? 0) < 0 ? down : up),
      borderWidth: 0,
      borderRadius: 1,
      barPercentage: 0.85,
      categoryPercentage: 0.9,
      minBarLength: 1
    }]
  }
})

const tooltipContent = computed<ChartTooltipContent | null>(() => {
  const item = hovered.value?.items[0]
  if (!item) return null
  const bucket = buckets.value[item.dataIndex]
  return {
    title: bucket ? formatBucketRange(bucket.start, bucket.end, props.interval, locale.value) : '',
    rows: [{
      key: 'change',
      label: t('chart.tooltipChange'),
      value: formatPercent(item.y),
      color: item.y < 0 ? barColors.value.down : barColors.value.up
    }]
  }
})

const chartOptions = computed<ChartOptions<'bar'>>(() => {
  const grid = isDark.value ? 'rgba(232,223,204,0.07)' : 'rgba(40,35,29,0.08)'
  const zero = isDark.value ? 'rgba(232,223,204,0.35)' : 'rgba(40,35,29,0.35)'
  const tick = isDark.value ? '#ada18d' : '#584f42'
  const visible = props.view ?? props.window
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 150 },
    transitions: { active: { animation: { duration: 0 } } },
    plugins: {
      legend: { display: false },
      tooltip: tooltipOptions
    },
    scales: {
      x: {
        type: 'linear',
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
        grid: {
          color: ctx => ctx.tick?.value === 0 ? zero : grid,
          lineWidth: ctx => ctx.tick?.value === 0 ? 1.5 : 1
        },
        grace: '10%',
        afterFit: (scale) => {
          scale.width = CHART_Y_AXIS_WIDTH
        },
        ticks: {
          color: tick,
          callback: value => formatPercent(Number(value), 1)
        }
      }
    }
  }
})
</script>

<template>
  <div class="relative h-[160px] sm:h-[200px] w-full">
    <div
      v-if="loading"
      class="h-full w-full flex items-center justify-center"
    >
      <div class="flex items-center gap-2 text-sm text-muted">
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin"
        />
        {{ t('chart.changeLoading') }}
      </div>
    </div>
    <div
      v-else-if="!changes.length"
      class="h-full w-full flex items-center justify-center px-4"
    >
      <p class="max-w-md text-center text-xs text-muted">
        {{ t('chart.changeEmpty') }}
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
