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
import { formatBucketRange, chartBuckets, type ChartInterval, type TimeWindow } from '~/utils/chartInterval'
import { baseChartOptions, fixedAxisWidth, timeScaleOptions } from '~/utils/chartOptions'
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

type XYPoint = { x: number, y: number | null }

const props = defineProps<{
  kind: 'rsi' | 'volatility'
  closes: TimedValue[]
  interval: ChartInterval
  window: TimeWindow
  view?: TimeWindow | null
}>()

const { t, locale } = useI18n()
const { hovered, clearTooltip, tooltipOptions } = useChartTooltip()
const { colors } = useChartTheme()

const buckets = computed(() => chartBuckets(props.window, props.interval))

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

const chartData = computed<ChartData<'line', XYPoint[]>>(() => {
  const byT = new Map(values.value.map(point => [point.t, point.v]))
  const line = colors.value.accent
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
    const first = buckets.value[0]?.center ?? props.window.min
    const last = buckets.value.at(-1)?.center ?? props.window.max
    for (const level of [RSI_OVERBOUGHT, RSI_OVERSOLD]) {
      datasets.push({
        label: String(level),
        data: [{ x: first, y: level }, { x: last, y: level }],
        borderColor: colors.value.guide,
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
    rows: [{ key: props.kind, label: title.value, value: formatValue(item.y), color: colors.value.accent }]
  }
})

const chartOptions = computed<ChartOptions<'line'>>(() => {
  return {
    ...baseChartOptions(),
    plugins: {
      legend: { display: false },
      tooltip: {
        ...tooltipOptions,
        filter: item => item.datasetIndex === 0 && item.parsed.y !== null
      }
    },
    scales: {
      x: timeScaleOptions({ colors: colors.value, locale: locale.value, view: props.view ?? props.window }),
      y: {
        min: props.kind === 'rsi' ? 0 : undefined,
        max: props.kind === 'rsi' ? 100 : undefined,
        beginAtZero: true,
        grid: { color: colors.value.grid },
        afterFit: fixedAxisWidth,
        ticks: {
          color: colors.value.text,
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
