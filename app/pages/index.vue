<script setup lang="ts">
import { useCurrencyDashboard } from '~/composables/useCurrencyDashboard'

const {
  league,
  type,
  targetId,
  selectedIds,
  range,
  logScale,
  showExtreme,
  leaguesQuery,
  exchangeQuery,
  historyQuery,
  lineById,
  targetName,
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
  wantsHistory,
  selectDefaults,
  clearSelection,
  toggleCurrency
} = useCurrencyDashboard()
</script>

<template>
  <UContainer class="py-6 sm:py-8 space-y-6">
    <div class="space-y-1">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="text-2xl sm:text-3xl font-semibold tracking-tight text-highlighted">
          Currency market
        </h1>
        <UBadge
          color="primary"
          variant="subtle"
          size="sm"
        >
          PoE2
        </UBadge>
      </div>
      <p class="text-sm text-muted max-w-2xl">
        Live exchange rates from poe.ninja, proxied through this server and cached to respect the API rate limit.
      </p>
    </div>

    <UAlert
      v-if="showRateLimitBanner"
      color="warning"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      title="Rate limit reached"
      :description="rateLimitHint ?? undefined"
    />

    <UAlert
      v-else-if="exchangeQuery.isError.value && rateLimitHint"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      title="Could not load exchange data"
      :description="rateLimitHint"
    />

    <UAlert
      v-if="isEmptyPayload && !exchangeQuery.isLoading.value"
      color="info"
      variant="subtle"
      icon="i-lucide-info"
      title="No data for this league / category"
      description="poe.ninja returned an empty result for this selection. This often happens for inactive leagues (e.g. “Standard” in some PoE2 seasons). Try a different league or category."
    />

    <DashboardControls
      v-model:league="league"
      v-model:type="type"
      v-model:target-id="targetId"
      v-model:range="range"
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

    <DashboardStats :items="stats" />

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <DashboardChartSection
        v-model:log-scale="logScale"
        :series="displaySeries"
        :range="range"
        :target-name="targetName"
        :loading="exchangeQuery.isLoading.value || (wantsHistory && historyQuery.isLoading.value)"
        :extreme-selected="extremeSelected"
        :line-by-id="lineById"
      />

      <DashboardCurrencyPicker
        v-model:selected-ids="selectedIds"
        v-model:show-extreme="showExtreme"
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
      :series="displaySeries"
      :target-name="targetName"
      :loading="exchangeQuery.isLoading.value"
    />
  </UContainer>
</template>
