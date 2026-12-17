<script setup lang="ts">
import { formatChange, formatCompact, formatRate } from '~/utils/rates'
import { useCurrencyDetail } from '~/composables/useCurrencyDetail'

const {
  currencyId,
  league,
  type,
  targetId,
  range,
  invert,
  demoMode,
  demoAvailable,
  exchangeQuery,
  historyQuery,
  lineById,
  currencyLine,
  targetLine,
  targetName,
  targetOptions,
  rangeOptions,
  series,
  rangeChange,
  rangeSparkline,
  rateInTarget,
  inverseRate,
  primaryCurrencyName,
  provider,
  sparklineWindowHours,
  loading,
  notFound
} = useCurrencyDetail()

const logScale = ref(false)
const coinName = computed(() => currencyLine.value?.name ?? currencyId.value)
const typeLabel = computed(() => type.value.replace(/([a-z])([A-Z])/g, '$1 $2'))
const rangeLabel = computed(() => range.value === 'all' ? 'All-time' : range.value)
const hasPair = computed(() => Boolean(currencyLine.value && targetLine.value))
const errorMessage = computed(() => {
  const err = exchangeQuery.error.value as { statusCode?: number, statusMessage?: string, message?: string } | null
  if (!err) return null
  if (err.statusCode === 429) return 'Rate limit reached on the data provider. The server backs off automatically — please wait a moment and retry.'
  return err.statusMessage || err.message || 'Failed to load currency data.'
})

function changeColor(value: number | undefined): 'success' | 'error' | 'neutral' {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'neutral'
  return value > 0 ? 'success' : 'error'
}
</script>

<template>
  <UContainer class="py-6 sm:py-8 lg:py-10">
    <div class="space-y-6 lg:space-y-8">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <NuxtLink
          to="/"
          class="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-highlighted transition-colors"
        >
          <UIcon
            name="i-lucide-arrow-left"
            class="size-3.5"
          />
          Back to market
        </NuxtLink>
        <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span class="inline-flex items-center gap-1.5 rounded-lg border border-default bg-elevated/60 px-3 py-1.5 shadow-sm">
            <UIcon
              name="i-lucide-database"
              class="size-3.5 text-dimmed"
            />
            {{ provider ?? '—' }}
          </span>
          <span class="inline-flex items-center gap-1.5 rounded-lg border border-default bg-elevated/60 px-3 py-1.5 shadow-sm">
            <span
              class="size-1.5 rounded-full"
              :class="exchangeQuery.isError.value ? 'bg-error' : 'bg-success'"
            />
            {{ exchangeQuery.isError.value ? 'Feed unavailable' : 'Live via cache' }}
          </span>
        </div>
      </div>

      <section class="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex min-w-0 items-center gap-4">
          <div class="flex size-14 sm:size-16 shrink-0 items-center justify-center rounded-2xl bg-elevated ring-1 ring-default/80 shadow-sm">
            <img
              v-if="currencyLine?.image"
              :src="currencyLine.image"
              :alt="coinName"
              class="size-9 sm:size-10 object-contain"
              loading="lazy"
            >
            <UIcon
              v-else
              name="i-lucide-coins"
              class="size-6 text-dimmed"
            />
          </div>
          <div class="min-w-0">
            <h1 class="truncate text-2xl sm:text-3xl font-semibold tracking-tight text-highlighted">
              {{ coinName }}
            </h1>
            <p class="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span class="font-mono">{{ currencyId }}</span>
              <span
                v-if="currencyLine?.category"
                class="text-dimmed"
              >· {{ currencyLine.category }}</span>
            </p>
            <div class="mt-2 flex flex-wrap gap-1.5">
              <UBadge
                color="neutral"
                variant="subtle"
                size="sm"
              >
                {{ league || 'no league' }}
              </UBadge>
              <UBadge
                color="neutral"
                variant="subtle"
                size="sm"
              >
                {{ typeLabel }}
              </UBadge>
            </div>
          </div>
        </div>
      </section>

      <UAlert
        v-if="exchangeQuery.isError.value"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        title="Could not load currency data"
        :description="errorMessage ?? undefined"
        class="rounded-xl"
      />

      <UAlert
        v-else-if="notFound"
        color="neutral"
        variant="subtle"
        icon="i-lucide-search-x"
        title="Currency not found"
        :description="`“${currencyId}” is not part of the loaded ${typeLabel} list for ${league}.`"
        class="rounded-xl"
      />

      <div
        v-else-if="exchangeQuery.isLoading.value && !hasPair"
        class="flex items-center justify-center gap-2 rounded-xl border border-default bg-elevated/60 py-14 text-sm text-muted"
      >
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin text-primary"
        />
        Loading currency…
      </div>

      <template v-else>
        <UCard
          :ui="{
            root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated overflow-hidden',
            body: 'p-4 sm:p-5'
          }"
        >
          <div class="grid gap-4 md:grid-cols-2">
            <div class="space-y-1.5">
              <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Compare with</label>
              <USelectMenu
                v-model="targetId"
                :items="targetOptions"
                value-key="value"
                label-key="label"
                :loading="exchangeQuery.isLoading.value"
                placeholder="Select comparison currency"
                searchable
                class="w-full"
              />
            </div>
            <div class="space-y-1.5">
              <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Time range</label>
              <USelect
                v-model="range"
                :items="rangeOptions"
                value-key="value"
                label-key="label"
                class="w-full"
              />
            </div>
          </div>
          <div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-default/80 pt-3">
            <div class="flex flex-wrap items-center gap-4">
              <label class="inline-flex items-center gap-2 text-xs text-muted cursor-pointer select-none">
                <USwitch
                  v-model="invert"
                  size="sm"
                />
                <span>Invert chart direction</span>
              </label>
              <label
                v-if="demoAvailable"
                class="inline-flex items-center gap-2 text-xs text-muted cursor-pointer select-none"
              >
                <USwitch
                  v-model="demoMode"
                  size="sm"
                />
                <span class="inline-flex items-center gap-1.5">
                  <UIcon
                    v-if="demoMode && historyQuery.isLoading.value"
                    name="i-lucide-loader-circle"
                    class="size-3.5 animate-spin text-primary"
                  />
                  {{ demoMode && historyQuery.isLoading.value ? 'Preparing demo data…' : 'Demo history' }}
                </span>
              </label>
            </div>
            <p class="text-[11px] text-dimmed">
              {{ invert ? `Showing ${coinName} per 1 ${targetName}` : `Showing ${targetName} per 1 ${coinName}` }}
            </p>
          </div>
        </UCard>

        <div
          v-if="hasPair"
          class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <UCard
            :ui="{
              root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
              body: 'p-4 sm:p-5'
            }"
          >
            <p class="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
              1 {{ coinName }}
            </p>
            <p class="mt-2 text-xl sm:text-2xl font-semibold tracking-tight text-highlighted tabular-nums">
              {{ rateInTarget !== null ? formatRate(rateInTarget) : '—' }}
              <span class="text-sm font-medium text-muted">{{ targetName }}</span>
            </p>
          </UCard>

          <UCard
            :ui="{
              root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
              body: 'p-4 sm:p-5'
            }"
          >
            <p class="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
              1 {{ targetName }}
            </p>
            <p class="mt-2 text-xl sm:text-2xl font-semibold tracking-tight text-highlighted tabular-nums">
              {{ inverseRate !== null ? formatRate(inverseRate) : '—' }}
              <span class="text-sm font-medium text-muted">{{ coinName }}</span>
            </p>
          </UCard>

          <UCard
            :ui="{
              root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
              body: 'p-4 sm:p-5'
            }"
          >
            <p class="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
              {{ rangeLabel }} change
            </p>
            <div class="mt-2 flex items-center justify-between gap-3">
              <UBadge
                :color="changeColor(rangeChange)"
                variant="subtle"
                size="sm"
                class="tabular-nums font-medium"
              >
                {{ formatChange(rangeChange) }}
              </UBadge>
              <DashboardSparkline
                v-if="rangeSparkline?.length"
                :values="rangeSparkline"
                :positive="(rangeChange ?? 0) >= 0"
                :width="72"
                :height="26"
                class="shrink-0 opacity-90"
              />
            </div>
          </UCard>

          <UCard
            :ui="{
              root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
              body: 'p-4 sm:p-5'
            }"
          >
            <p class="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
              Traded volume
            </p>
            <p class="mt-2 text-xl sm:text-2xl font-semibold tracking-tight text-highlighted tabular-nums">
              {{ formatCompact(currencyLine?.volumePrimaryValue) }}
            </p>
            <p
              v-if="primaryCurrencyName"
              class="mt-1 text-xs text-dimmed"
            >
              in {{ primaryCurrencyName }}
            </p>
          </UCard>
        </div>

        <DashboardChartSection
          v-model:log-scale="logScale"
          :series="series"
          :range="range"
          :target-name="targetName"
          :display-unit="invert ? 'selected currency' : targetName"
          :invert-rate="invert"
          :provider="provider ?? 'poe.ninja'"
          :sparkline-window-hours="sparklineWindowHours"
          :snapshot-interval-minutes="historyQuery.data.value?.snapshotIntervalMinutes"
          :resolution-minutes="historyQuery.data.value?.resolutionMinutes ?? null"
          allow-candles
          :demo-mode="demoMode"
          :demo-preparing="demoMode && historyQuery.isLoading.value"
          :loading="loading"
          :extreme-selected="[]"
          :volume-unit="primaryCurrencyName"
          :line-by-id="lineById"
        />
      </template>
    </div>
  </UContainer>
</template>
