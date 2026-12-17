<script setup lang="ts">
import type { CurrencySeries } from '~~/shared/types/poe'
import type { ResolvedLine } from '~/utils/rates'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { DEFAULT_SNAPSHOT_INTERVAL_MINUTES, formatSnapshotIntervalLabel } from '~~/shared/types/constants'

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
  demoPreparing?: boolean
  sourceNote?: string | null
  volumeUnit?: string | null
  loading: boolean
  extremeSelected: string[]
  lineById: Map<string, ResolvedLine>
}>()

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

const logScale = defineModel<boolean>('logScale', { required: true })

const chart = ref<{ resetZoom?: () => void } | null>(null)
const zoomed = ref(false)
const zoomKeyLabel = ref('Ctrl')
const chartType = ref<'line' | 'candles'>('line')
const effectiveChartType = computed<'line' | 'candles'>(() =>
  props.range === '7d' ? 'line' : chartType.value
)

watch(effectiveChartType, () => nextTick(resetZoom))

onMounted(() => {
  if (/Mac|iPhone|iPad/.test(navigator.platform ?? navigator.userAgent)) zoomKeyLabel.value = '\u2318'
})

function resetZoom() {
  chart.value?.resetZoom?.()
}
</script>

<template>
  <UCard
    :ui="{
      root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated overflow-hidden',
      header: 'p-4 sm:p-5 border-b border-default/80 bg-elevated/30',
      body: 'p-4 sm:p-5 space-y-4'
    }"
  >
    <template #header>
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <h2 class="text-base font-semibold text-highlighted">
              Price history
            </h2>
            <UBadge
              color="neutral"
              variant="outline"
              size="sm"
              class="text-dimmed"
            >
              {{ range === '7d' ? '7d API' : demoMode ? 'Demo' : 'Snapshots' }}
            </UBadge>
          </div>
          <p
            v-if="sourceNote"
            class="text-[11px] text-dimmed"
          >
            {{ sourceNote }}
          </p>
          <p class="text-xs text-muted">
            <span v-if="range === '7d'">7-day trend from the upstream API ({{ provider }}).</span>
            <span v-else-if="demoMode">
              Synthetic demo history ({{ snapshotIntervalLabel }}), generated locally.
              <template v-if="resolutionLabel"> Aggregated as {{ resolutionLabel }} OHLC.</template>
              Switch demo history off to return to real snapshots.
            </span>
            <span v-else>
              Locally collected snapshots ({{ snapshotIntervalLabel }}).
              <template v-if="resolutionLabel"> Aggregated as {{ resolutionLabel }} OHLC.</template>
              Points are added by live requests and the scheduled task.
            </span>
          </p>
        </div>

        <div class="flex items-center gap-3 shrink-0">
          <div
            v-if="allowCandles && range !== '7d'"
            class="inline-flex items-center rounded-lg border border-default p-0.5"
          >
            <UButton
              color="neutral"
              :variant="effectiveChartType === 'line' ? 'solid' : 'ghost'"
              size="xs"
              class="cursor-pointer"
              @click="chartType = 'line'"
            >
              Line
            </UButton>
            <UButton
              color="neutral"
              :variant="effectiveChartType === 'candles' ? 'solid' : 'ghost'"
              size="xs"
              class="cursor-pointer"
              @click="chartType = 'candles'"
            >
              Candles
            </UButton>
          </div>
          <UButton
            v-if="zoomed"
            color="neutral"
            variant="outline"
            size="xs"
            icon="i-lucide-rotate-ccw"
            class="cursor-pointer"
            @click="resetZoom"
          >
            Reset zoom
          </UButton>
          <label class="inline-flex items-center gap-2 text-xs text-muted cursor-pointer select-none">
            <USwitch
              v-model="logScale"
              size="sm"
            />
            <span>Log scale</span>
          </label>
        </div>
      </div>
    </template>

    <UAlert
      v-if="extremeSelected.length && !logScale"
      color="neutral"
      variant="subtle"
      icon="i-lucide-info"
      :description="`“${extremeSelected.map(id => lineById.get(id)?.name ?? id).join(', ')}” can flatten other lines. Log scale may help.`"
      class="rounded-lg"
    />

    <div class="rounded-lg border border-default/70 bg-default/30 p-2 sm:p-3">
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
        :loading-label="demoPreparing ? 'Preparing demo history…' : 'Loading chart…'"
        @zoom-change="zoomed = $event"
      />
    </div>

    <p class="text-[11px] text-dimmed">
      Drag on the chart to zoom into a range &middot; {{ zoomKeyLabel }} + scroll to zoom &middot; Shift + drag to pan &middot; double-click to reset.
    </p>

    <div
      v-if="range !== '7d'"
      class="space-y-2 border-t border-default/80 pt-4"
    >
      <div class="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 class="text-sm font-semibold text-highlighted">
            Trade volume
          </h3>
          <p class="text-[11px] text-muted">
            Historical traded market volume from stored snapshots{{ volumeUnit ? ` in ${volumeUnit}` : '' }}. Bucketed values are averages per interval.
          </p>
        </div>
      </div>
      <div class="rounded-lg border border-default/70 bg-default/30 p-2 sm:p-3">
        <DashboardCurrencyVolumeChart
          :series="series"
          :range="range"
          :snapshot-interval-minutes="snapshotIntervalMinutes"
          :resolution-minutes="resolutionMinutes"
          :volume-unit="volumeUnit"
          :loading="loading"
        />
      </div>
    </div>

    <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-[11px] text-dimmed">
      <p>
        <span v-if="invertRate">Values shown as <span class="font-medium text-muted">selected currency per 1 {{ targetName }}</span>.</span>
        <span v-else>Values shown in <span class="font-medium text-muted">{{ targetName }}</span>.</span>
      </p>
      <p class="font-mono text-[10px] sm:text-[11px]">
        {{ invertRate ? 'price = primaryValue(target) / primaryValue(coin)' : 'price = primaryValue(coin) / primaryValue(target)' }}
      </p>
    </div>
  </UCard>
</template>
