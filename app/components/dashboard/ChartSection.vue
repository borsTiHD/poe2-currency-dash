<script setup lang="ts">
import type { CurrencySeries } from '~~/shared/types/poe'
import type { ResolvedLine } from '~/utils/rates'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { DEFAULT_SNAPSHOT_INTERVAL_MINUTES, TRADE_TOTAL_MATCHES_CAP, formatSnapshotIntervalLabel } from '~~/shared/types/constants'
import { formatCompact } from '~/utils/rates'
import { buildCandles, flatCandleShare } from '~/utils/candles'

const { t } = useI18n()
const { tradeIntervalMinutes } = useAppFeatures()
const props = defineProps<{
  series: CurrencySeries[]
  range: RangeMode
  targetName: string
  displayUnit: string
  invertRate: boolean
  provider: string
  sparklineWindowHours: number
  snapshotIntervalMinutes?: number
  resolutionMinutes?: number | null
  allowCandles?: boolean
  demoMode?: boolean
  tracked?: boolean
  demoPreparing?: boolean
  sourceNote?: string | null
  volumeUnit?: string | null
  loading: boolean
  extremeSelected: string[]
  lineById: Map<string, ResolvedLine>
}>()

const tradeIntervalLabel = computed(() => formatSnapshotIntervalLabel(tradeIntervalMinutes.value))
const snapshotIntervalLabel = computed(() =>
  formatSnapshotIntervalLabel(props.snapshotIntervalMinutes ?? DEFAULT_SNAPSHOT_INTERVAL_MINUTES)
)
const resolutionLabel = computed(() => {
  const minutes = props.resolutionMinutes
  if (!minutes) return null
  if (minutes % 1440 === 0) return `${minutes / 1440} d`
  if (minutes % 60 === 0) return `${minutes / 60} h`
  return `${minutes} min`
})
const aggregatedNote = computed(() =>
  resolutionLabel.value ? t('chart.aggregated', { resolution: resolutionLabel.value }) : ''
)
const volumeDescription = computed(() => t('chart.volumeDescription', {
  unit: props.volumeUnit ? t('chart.volumeUnitSuffix', { unit: props.volumeUnit }) : ''
}))
const sourceKind = computed<'external' | 'tracked' | 'demo' | 'snapshots'>(() => {
  if (props.range === '7d') return props.tracked ? 'tracked' : 'external'
  return props.demoMode ? 'demo' : 'snapshots'
})
const sourceBadge = computed(() => {
  switch (sourceKind.value) {
    case 'external': return { icon: 'i-lucide-globe', label: t('chart.badgeApi', { provider: props.provider }) }
    case 'tracked': return { icon: 'i-lucide-database', label: t('chart.badgeTracked') }
    case 'demo': return { icon: 'i-lucide-flask-conical', label: t('chart.badgeDemo') }
    default: return { icon: 'i-lucide-database', label: t('chart.badgeSnapshots') }
  }
})
const loadingLabel = computed(() =>
  props.demoPreparing ? t('chart.preparingDemo') : t('chart.loading')
)

const logScale = defineModel<boolean>('logScale', { required: true })

const chart = ref<{ resetZoom?: () => void } | null>(null)
const zoomed = ref(false)
const zoomKeyLabel = ref('Ctrl')
const chartType = ref<'line' | 'candles'>('line')
const effectiveChartType = computed<'line' | 'candles'>(() =>
  props.range === '7d' ? 'line' : chartType.value
)

const candleHint = computed(() => {
  if (effectiveChartType.value !== 'candles' || props.resolutionMinutes) return null
  const stepMs = (props.snapshotIntervalMinutes ?? DEFAULT_SNAPSHOT_INTERVAL_MINUTES) * 60 * 1000
  const candles = props.series.flatMap(s => [...buildCandles(s.history, stepMs * 2).values()])
  const mostlyFlat = candles.length > 0 && flatCandleShare(candles) >= 0.5
  return {
    text: t('chart.candlesRawHint', { interval: snapshotIntervalLabel.value }),
    flat: mostlyFlat ? t('chart.candlesFlatHint') : null
  }
})

watch(effectiveChartType, () => nextTick(resetZoom))

onMounted(() => {
  if (/Mac|iPhone|iPad/.test(navigator.platform ?? navigator.userAgent)) zoomKeyLabel.value = '\u2318'
})

function resetZoom() {
  chart.value?.resetZoom?.()
}
</script>

<template>
  <section class="min-w-0 border border-default bg-elevated">
    <header class="flex flex-col gap-3 border-b border-default px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div class="min-w-0 space-y-0.5">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('chart.title') }}
          </h2>
          <span
            class="inline-flex items-center gap-1 font-condensed text-xs font-semibold tracking-[0.12em] uppercase"
            :class="sourceKind === 'external' ? 'text-info' : 'text-primary'"
          >
            <UIcon
              :name="sourceBadge.icon"
              class="size-3.5 shrink-0"
              aria-hidden="true"
            />
            {{ sourceBadge.label }}
          </span>
        </div>
        <p class="text-xs text-muted">
          <span v-if="sourceKind === 'external'">{{ t('chart.subtitle7d', { provider }) }}</span>
          <span v-else-if="sourceKind === 'tracked'">{{ t('chart.subtitleTracked7d') }}</span>
          <span v-else-if="demoMode">{{ t('chart.subtitleDemo', { interval: snapshotIntervalLabel, agg: aggregatedNote }) }}</span>
          <span v-else-if="tracked">{{ t('chart.subtitleTrackedSnapshots', { interval: snapshotIntervalLabel, tradeInterval: tradeIntervalLabel, agg: aggregatedNote }) }}</span>
          <span v-else>{{ t('chart.subtitleSnapshots', { interval: snapshotIntervalLabel, agg: aggregatedNote }) }}</span>
        </p>
        <p
          v-if="sourceNote"
          class="text-xs text-dimmed"
        >
          {{ sourceNote }}
        </p>
      </div>

      <div class="flex shrink-0 flex-wrap items-center gap-3">
        <div
          v-if="allowCandles && range !== '7d'"
          class="inline-flex"
          role="radiogroup"
          :aria-label="t('chart.title')"
        >
          <button
            v-for="(mode, index) in (['line', 'candles'] as const)"
            :key="mode"
            type="button"
            role="radio"
            :aria-checked="effectiveChartType === mode"
            class="h-7 border px-3 font-condensed text-sm font-medium transition-colors"
            :class="[
              index > 0 ? '-ml-px' : '',
              effectiveChartType === mode
                ? 'relative z-10 border-primary bg-primary text-inverted'
                : 'border-accented text-toned hover:bg-muted hover:text-highlighted'
            ]"
            @click="chartType = mode"
          >
            {{ mode === 'line' ? t('chart.line') : t('chart.candles') }}
          </button>
        </div>
        <UButton
          v-if="zoomed"
          color="neutral"
          variant="outline"
          size="xs"
          icon="i-lucide-rotate-ccw"
          @click="resetZoom"
        >
          {{ t('chart.resetZoom') }}
        </UButton>
        <label class="inline-flex cursor-pointer items-center gap-2 text-xs text-muted select-none">
          <USwitch
            v-model="logScale"
            size="sm"
          />
          <span>{{ t('chart.logScale') }}</span>
        </label>
      </div>
    </header>

    <div class="space-y-3 px-2 pt-4 pb-3 sm:px-4">
      <UAlert
        v-if="extremeSelected.length && !logScale"
        color="neutral"
        variant="subtle"
        icon="i-lucide-info"
        :description="t('chart.extremeWarning', { names: extremeSelected.map(id => lineById.get(id)?.name ?? id).join(', ') })"
        class="mx-2 w-auto sm:mx-1"
      />

      <UAlert
        v-if="candleHint"
        color="neutral"
        variant="subtle"
        icon="i-lucide-chart-candlestick"
        :description="candleHint.flat ? `${candleHint.text} ${candleHint.flat}` : candleHint.text"
        class="mx-2 w-auto sm:mx-1"
      />

      <DashboardCurrencyChart
        ref="chart"
        :series="series"
        :mode="range === '7d' ? '7d' : 'history'"
        :range="range"
        :target-name="targetName"
        :display-unit="displayUnit"
        :invert-rate="invertRate"
        :log-scale="logScale"
        :sparkline-window-hours="sparklineWindowHours"
        :snapshot-interval-minutes="snapshotIntervalMinutes"
        :resolution-minutes="resolutionMinutes"
        :chart-type="effectiveChartType"
        :loading="loading"
        :loading-label="loadingLabel"
        @zoom-change="zoomed = $event"
      />

      <p class="px-2 text-[11px] text-dimmed sm:px-1">
        {{ t('chart.zoomHelp', { modifier: zoomKeyLabel }) }}
      </p>
    </div>

    <div
      v-if="range !== '7d'"
      class="border-t border-default px-2 pt-4 pb-3 sm:px-4"
    >
      <div class="mb-2 px-2 sm:px-1">
        <h3 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
          {{ tracked ? t('chart.listingsTitle') : t('chart.volumeTitle') }}
        </h3>
        <p class="text-xs text-muted">
          {{ tracked ? t('chart.listingsDescription', { cap: formatCompact(TRADE_TOTAL_MATCHES_CAP) }) : volumeDescription }}
        </p>
      </div>
      <DashboardCurrencyVolumeChart
        :series="series"
        :range="range"
        :snapshot-interval-minutes="snapshotIntervalMinutes"
        :resolution-minutes="resolutionMinutes"
        :volume-unit="volumeUnit"
        :listings="tracked"
        :loading="loading"
      />
    </div>

    <footer class="flex flex-col gap-1 border-t border-default px-4 py-2.5 text-[11px] text-dimmed sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <p>
        <span v-if="invertRate">{{ t('chart.invertValues', { unit: t('common.selectedCurrency'), target: targetName }) }}</span>
        <span v-else>{{ t('chart.valuesShownIn', { target: targetName }) }}</span>
      </p>
      <p class="font-mono text-[11px]">
        {{ invertRate ? 'price = primaryValue(target) / primaryValue(coin)' : 'price = primaryValue(coin) / primaryValue(target)' }}
      </p>
    </footer>
  </section>
</template>
