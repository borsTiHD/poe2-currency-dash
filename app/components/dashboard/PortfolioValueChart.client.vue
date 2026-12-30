<script setup lang="ts">
import { Line } from 'vue-chartjs'
import {
  Chart as ChartJS,
  Filler,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  type ChartData,
  type ChartOptions
} from 'chart.js'
import type { PortfolioHistoryPoint } from '~/utils/portfolio'
import type { ChartTooltipContent } from '~/utils/chartTooltip'
import { formatCompact, relativeLabel } from '~/utils/rates'
import { formatTimeTick, tickStepIsSubDay, timeTicks } from '~/utils/chartInterval'

ChartJS.register(LinearScale, PointElement, LineElement, Tooltip, Filler)

const props = defineProps<{
  points: PortfolioHistoryPoint[]
  unit: string
}>()

const { t, locale } = useI18n()
const { hovered, clearTooltip, tooltipOptions } = useChartTooltip()
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')

const chartData = computed<ChartData<'line', Array<{ x: number, y: number }>>>(() => ({
  datasets: [{
    label: t('portfolio.chartLabel'),
    data: props.points.map(point => ({ x: point.t, y: point.v })),
    borderColor: '#c39340',
    backgroundColor: isDark.value ? 'rgba(195,147,64,0.14)' : 'rgba(195,147,64,0.18)',
    fill: 'origin',
    borderWidth: 2,
    pointRadius: props.points.length === 1 ? 3 : 0,
    pointHoverRadius: 3,
    tension: 0.15,
    spanGaps: false
  }]
}))

const tooltipContent = computed<ChartTooltipContent | null>(() => {
  const item = hovered.value?.items[0]
  if (!item) return null
  return {
    title: relativeLabel(new Date(item.x).toISOString(), locale.value),
    rows: [{ key: 'value', label: t('portfolio.chartLabel'), value: `${formatCompact(item.y)} ${props.unit}`, color: '#c39340' }]
  }
})

const chartOptions = computed<ChartOptions<'line'>>(() => {
  const grid = isDark.value ? 'rgba(232,223,204,0.07)' : 'rgba(40,35,29,0.08)'
  const tick = isDark.value ? '#ada18d' : '#584f42'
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
        grid: { color: grid },
        ticks: { color: tick, callback: value => formatCompact(Number(value)) },
        title: { display: true, text: props.unit, color: tick, font: { size: 11 } }
      }
    }
  }
})
</script>

<template>
  <div class="relative h-[240px] w-full sm:h-[280px]">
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
</template>
