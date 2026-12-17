<script setup lang="ts">
import { useCurrencyDashboard } from '~/composables/useCurrencyDashboard'

const router = useRouter()

const {
  league,
  type,
  targetId,
  selectedIds,
  range,
  logScale,
  invertRate,
  statCurrencyIds,
  demoMode,
  demoAvailable,
  tradeSearchEnabled,
  leaguesQuery,
  exchangeQuery,
  historyQuery,
  lineById,
  targetLine,
  targetName,
  primaryCurrencyName,
  displayUnit,
  provider,
  sparklineWindowHours,
  availableIdSet,
  currencyOptions,
  targetOptions,
  leagueOptions,
  typeOptions,
  rangeOptions,
  displaySeries,
  lastUpdated,
  isEmptyPayload,
  rateLimitHint,
  showRateLimitBanner,
  stats,
  extremeSelected,
  sourceNote,
  wantsHistory,
  selectDefaults,
  clearSelection,
  toggleCurrency
} = useCurrencyDashboard()

function openCurrency(id: string) {
  router.push({
    path: `/currency/${encodeURIComponent(id)}`,
    query: { league: league.value, type: type.value, target: targetId.value, range: range.value }
  })
}
</script>

<template>
  <UContainer class="py-6 sm:py-8 lg:py-10">
    <div class="space-y-6 lg:space-y-8">
      <section class="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div class="space-y-2 max-w-2xl">
          <div class="flex flex-wrap items-center gap-3">
            <h1 class="text-3xl sm:text-4xl font-semibold tracking-tight text-highlighted">
              Currency market
            </h1>
            <UBadge
              color="primary"
              variant="subtle"
              size="sm"
              class="font-medium"
            >
              Path of Exile 2
            </UBadge>
          </div>
          <p class="text-sm sm:text-[15px] leading-6 text-muted">
            Track exchange rates, compare currencies, and inspect short-term price movement.
            Data is fetched through the local server cache to stay within poe.ninja limits.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2 text-xs">
          <div class="inline-flex items-center gap-2 rounded-lg border border-default bg-elevated/60 px-3 py-2 text-muted shadow-sm">
            <span
              class="size-1.5 rounded-full"
              :class="exchangeQuery.isError.value ? 'bg-error' : 'bg-success'"
            />
            <span>{{ exchangeQuery.isError.value ? 'Feed unavailable' : 'Live via cache' }}</span>
          </div>
          <div class="inline-flex items-center gap-2 rounded-lg border border-default bg-elevated/60 px-3 py-2 text-muted shadow-sm">
            <UIcon
              name="i-lucide-clock-3"
              class="size-3.5 text-dimmed"
            />
            <span>Updated {{ lastUpdated ?? '—' }}</span>
          </div>
          <div class="inline-flex items-center gap-2 rounded-lg border border-default bg-elevated/60 px-3 py-2 text-muted shadow-sm">
            <UIcon
              name="i-lucide-database"
              class="size-3.5 text-dimmed"
            />
            <span>Source {{ provider ?? '—' }}</span>
          </div>
        </div>
      </section>

      <UAlert
        v-if="showRateLimitBanner"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        title="Rate limit reached"
        :description="rateLimitHint ?? undefined"
        class="rounded-xl"
      />

      <UAlert
        v-else-if="exchangeQuery.isError.value && rateLimitHint"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        title="Could not load exchange data"
        :description="rateLimitHint"
        class="rounded-xl"
      />

      <UAlert
        v-if="isEmptyPayload && !exchangeQuery.isLoading.value"
        color="info"
        variant="subtle"
        icon="i-lucide-info"
        title="No data for this league / category"
        description="poe.ninja returned an empty result for this selection. This often happens for inactive leagues. Try a different league or category."
        class="rounded-xl"
      />

      <DashboardControls
        v-model:league="league"
        v-model:type="type"
        v-model:target-id="targetId"
        v-model:range="range"
        v-model:invert-rate="invertRate"
        v-model:demo-mode="demoMode"
        :demo-available="demoAvailable"
        :demo-preparing="demoMode && historyQuery.isLoading.value"
        :league-options="leagueOptions"
        :type-options="typeOptions"
        :target-options="targetOptions"
        :range-options="rangeOptions"
        :leagues-loading="leaguesQuery.isLoading.value"
        :exchange-loading="exchangeQuery.isLoading.value"
        :exchange-fetching="exchangeQuery.isFetching.value"
        :last-updated="lastUpdated"
        :snapshot-count="historyQuery.data.value?.snapshotCount ?? 0"
      />

      <DashboardTradeSearch
        v-if="tradeSearchEnabled"
        :league="league"
      />

      <DashboardStats
        v-model:stat-currency-ids="statCurrencyIds"
        :items="stats"
        :currency-options="currencyOptions"
        @open="openCurrency"
      />

      <div class="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <DashboardChartSection
          v-model:log-scale="logScale"
          :series="displaySeries"
          :range="range"
          :target-name="targetName"
          :provider="provider ?? 'poe.ninja'"
          :sparkline-window-hours="sparklineWindowHours"
          :snapshot-interval-minutes="historyQuery.data.value?.snapshotIntervalMinutes"
          :resolution-minutes="historyQuery.data.value?.resolutionMinutes ?? null"
          :display-unit="displayUnit"
          :invert-rate="invertRate"
          :demo-mode="demoMode"
          :demo-preparing="demoMode && historyQuery.isLoading.value"
          :loading="exchangeQuery.isLoading.value || ((wantsHistory || demoMode) && historyQuery.isLoading.value)"
          :extreme-selected="extremeSelected"
          :source-note="sourceNote"
          :line-by-id="lineById"
        />

        <DashboardCurrencyPicker
          v-model:selected-ids="selectedIds"
          :currency-options="currencyOptions"
          :line-by-id="lineById"
          :available-id-set="availableIdSet"
          :exchange-loading="exchangeQuery.isLoading.value"
          @select-defaults="selectDefaults"
          @clear="clearSelection"
          @toggle="toggleCurrency"
        />
      </div>

      <DashboardCurrencyTable
        v-model:invert-rate="invertRate"
        :series="displaySeries"
        :target-name="targetName"
        :range="range"
        :target="targetLine"
        :volume-unit="primaryCurrencyName"
        :loading="exchangeQuery.isLoading.value"
        @open="openCurrency"
      />
    </div>
  </UContainer>
</template>
