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
import { formatBucketRange, intervalMs, chartBuckets, type ChartInterval, type TimeWindow } from '~/utils/chartInterval'
import { baseChartOptions, fixedAxisWidth, timeScaleOptions } from '~/utils/chartOptions'

ChartJS.register(LinearScale, BarController, BarElement, Tooltip)

type XYPoint = { x: number, y: number | null }

const props = defineProps<{
  series: CurrencySeries | null
  interval: ChartInterval | null
  window: TimeWindow | null
  view?: TimeWindow | null
  loading?: boolean
}>()

const { t, locale } = useI18n()
const { hovered, clearTooltip, tooltipOptions } = useChartTooltip()
const { colors } = useChartTheme()

const buckets = computed(() => chartBuckets(props.window, props.interval))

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

const chartData = computed<ChartData<'bar', XYPoint[]>>(() => {
  const byT = new Map(changes.value.map(point => [point.t, point.v]))
  const data = buckets.value.map(b => ({ x: b.center, y: byT.get(b.start) ?? null }))
  const { up, down } = colors.value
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
      color: item.y < 0 ? colors.value.down : colors.value.up
    }]
  }
})

const chartOptions = computed<ChartOptions<'bar'>>(() => {
  return {
    ...baseChartOptions(),
    plugins: {
      legend: { display: false },
      tooltip: tooltipOptions
    },
    scales: {
      x: timeScaleOptions({ colors: colors.value, locale: locale.value, view: props.view ?? props.window }),
      y: {
        grid: {
          color: ctx => ctx.tick?.value === 0 ? colors.value.guide : colors.value.grid,
          lineWidth: ctx => ctx.tick?.value === 0 ? 1.5 : 1
        },
        grace: '10%',
        afterFit: fixedAxisWidth,
        ticks: {
          color: colors.value.text,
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
