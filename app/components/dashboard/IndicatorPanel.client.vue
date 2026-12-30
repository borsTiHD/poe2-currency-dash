<script setup lang="ts">
import { Line } from 'vue-chartjs'
import {
  Chart as ChartJS,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  type ChartData,
  type ChartOptions
} from 'chart.js'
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
import {
  RSI_OVERBOUGHT,
  RSI_OVERSOLD,
  RSI_PERIOD,
  VOLATILITY_PERIOD,
  indicatorMinCandles,
  rsi,
  volatility,
  type TimedValue
} from '~/utils/indicators'
import type { ChartTooltipContent } from '~/utils/chartTooltip'

ChartJS.register(LinearScale, PointElement, LineElement, Tooltip)

type ViewWindow = { min: number, max: number }
type XYPoint = { x: number, y: number | null }

const props = defineProps<{
  kind: 'rsi' | 'volatility'
  closes: TimedValue[]
  interval: ChartInterval
  window: ViewWindow
  view?: ViewWindow | null
}>()

const { t, locale } = useI18n()
const { hovered, clearTooltip, tooltipOptions } = useChartTooltip()
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')

const buckets = computed(() => bucketGrid(props.window.min, props.window.max - 1, props.interval).map((start) => {
  const end = nextBucketStart(start, props.interval)
  return { start, end, center: start + (end - start) / 2 }
}))

const values = computed(() => props.kind === 'rsi' ? rsi(props.closes, RSI_PERIOD) : volatility(props.closes, VOLATILITY_PERIOD))
const minCandles = computed(() => indicatorMinCandles(props.kind))
const enoughData = computed(() => values.value.length > 0)

const title = computed(() => props.kind === 'rsi'
  ? t('chart.rsiTitle', { period: RSI_PERIOD })
  : t('chart.volatilityTitle', { period: VOLATILITY_PERIOD, interval: t(`chart.intervalLabels.${props.interval}`) }))
const description = computed(() => props.kind === 'rsi'
  ? t('chart.rsiDescription', { overbought: RSI_OVERBOUGHT, oversold: RSI_OVERSOLD })
  : t('chart.volatilityDescription'))

function formatValue(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return props.kind === 'rsi'
    ? value.toLocaleString(locale.value, { maximumFractionDigits: 0 })
    : `${value.toLocaleString(locale.value, { maximumFractionDigits: 2 })} %`
}

const lineColor = computed(() => isDark.value ? '#d9b25f' : '#9a6f22')

const chartData = computed<ChartData<'line', XYPoint[]>>(() => {
  const byT = new Map(values.value.map(point => [point.t, point.v]))
  const line = lineColor.value
  const data = buckets.value.map(b => ({ x: b.center, y: byT.get(b.start) ?? null }))
  const datasets: ChartData<'line', XYPoint[]>['datasets'] = [{
    label: title.value,
    data,
    borderColor: line,
    backgroundColor: line,
    borderWidth: 1.5,
    pointRadius: 0,
    pointHoverRadius: 3,
    tension: 0.2,
    spanGaps: false
  }]
  if (props.kind === 'rsi') {
    const guide = isDark.value ? 'rgba(232,223,204,0.35)' : 'rgba(40,35,29,0.35)'
    const first = buckets.value[0]?.center ?? props.window.min
    const last = buckets.value.at(-1)?.center ?? props.window.max
    for (const level of [RSI_OVERBOUGHT, RSI_OVERSOLD]) {
      datasets.push({
        label: String(level),
        data: [{ x: first, y: level }, { x: last, y: level }],
        borderColor: guide,
        borderDash: [4, 4],
        borderWidth: 1,
        pointRadius: 0,
        pointHoverRadius: 0
      })
    }
  }
  return { datasets }
})

const tooltipContent = computed<ChartTooltipContent | null>(() => {
  const item = hovered.value?.items[0]
  if (!item) return null
  const bucket = buckets.value[item.dataIndex]
  return {
    title: bucket ? formatBucketRange(bucket.start, bucket.end, props.interval, locale.value) : '',
    rows: [{ key: props.kind, label: title.value, value: formatValue(item.y), color: lineColor.value }]
  }
})

const chartOptions = computed<ChartOptions<'line'>>(() => {
  const grid = isDark.value ? 'rgba(232,223,204,0.07)' : 'rgba(40,35,29,0.08)'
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
      tooltip: {
        ...tooltipOptions,
        filter: item => item.datasetIndex === 0 && item.parsed.y !== null
      }
    },
    scales: {
      x: {
        type: 'linear',
        min: visible.min,
        max: visible.max,
        offset: false,
        grid: { color: grid },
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
        min: props.kind === 'rsi' ? 0 : undefined,
        max: props.kind === 'rsi' ? 100 : undefined,
        beginAtZero: true,
        grid: { color: grid },
        afterFit: (scale) => {
          scale.width = CHART_Y_AXIS_WIDTH
        },
        ticks: {
          color: tick,
          stepSize: props.kind === 'rsi' ? 25 : undefined,
          callback: value => props.kind === 'rsi' ? String(value) : `${Number(value).toLocaleString(locale.value, { maximumFractionDigits: 2 })} %`
        }
      }
    }
  }
})
</script>

<template>
  <div class="space-y-1">
    <div class="px-2 sm:px-1">
      <h3 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
        {{ title }}
      </h3>
      <p class="text-xs text-muted">
        {{ description }}
      </p>
    </div>
    <div
      v-if="!enoughData"
      class="mx-2 flex h-[110px] items-center justify-center border border-dashed border-default px-4 text-center text-xs text-muted sm:mx-1"
    >
      {{ t('chart.indicatorNotEnough', { needed: minCandles, count: closes.length }) }}
    </div>
    <div
      v-else
      class="relative h-[140px] w-full"
    >
      <Line
        :data="chartData"
        :options="chartOptions"
      />
      <DashboardChartTooltip
        :anchor="hovered?.anchor"
        :content="tooltipContent"
        @gone="clearTooltip"
      />
    </div>
  </div>
</template>
