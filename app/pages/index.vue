<script setup lang="ts">
import { useCurrencyDashboard } from '~/composables/useCurrencyDashboard'
import { currencyDetailLink } from '~/utils/routes'
import { buildMiniQuery } from '~/utils/miniView'
import type { ExchangeType } from '~~/shared/types/poe'

const { t } = useI18n()

const {
  league,
  scope,
  allCategories,
  targetId,
  targetAmount,
  rateAmount,
  selectedIds,
  range,
  logScale,
  percentView,
  invertRate,
  chartInterval,
  statCurrencyIds,
  demoMode,
  demoAvailable,
  leaguesQuery,
  exchangeQuery,
  historyQuery,
  historySince,
  lineById,
  targetLine,
  targetName,
  primaryCurrencyName,
  displayUnit,
  provider,
  isTrackedType,
  sparklineWindowHours,
  externalSparkline,
  availableIdSet,
  currencyOptions,
  targetOptions,
  leagueOptions,
  typeOptions,
  rangeOptions,
  displaySeries,
  tradeRecommendation,
  stability,
  movers,
  moversLiquidOnly,
  moversHideOutliers,
  moversOutlierCheck,
  moversWindow,
  moversLoading,
  lastUpdated,
  isEmptyPayload,
  rateLimitHint,
  showRateLimitBanner,
  stats,
  extremeSelected,
  sourceNote,
  wideSpread,
  chartLoading,
  exchangeFetching,
  loadingTypes,
  failedTypes,
  visibleItems,
  visibleCards,
  picker,
  cardPicker,
  typeOf,
  selectDefaults,
  clearSelection,
  toggleCurrency
} = useCurrencyDashboard()

const { isHidden } = useLayoutPreferences()

function currencyLink(id: string, itemType: ExchangeType = typeOf(id)) {
  return currencyDetailLink(id, {
    league: league.value,
    type: itemType,
    target: targetId.value,
    range: range.value,
    invert: invertRate.value,
    amount: targetAmount.value
  })
}

function stabilityLink(id: string, itemType: ExchangeType) {
  return currencyDetailLink(id, { league: league.value, type: itemType, target: 'divine', range: '7d' })
}

const miniLink = computed(() => ({
  path: '/mini',
  query: buildMiniQuery({
    items: selectedIds.value.map(id => ({ type: typeOf(id), id })),
    league: league.value,
    target: targetId.value,
    range: range.value,
    invert: invertRate.value
  })
}))
</script>

<template>
  <div>
    <DashboardControls
      v-model:league="league"
      v-model:type="scope"
      v-model:target-id="targetId"
      v-model:target-amount="targetAmount"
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
      :exchange-fetching="exchangeFetching"
      :feed-error="exchangeQuery.isError.value"
      :last-updated="lastUpdated"
      :snapshot-count="historyQuery.data.value?.snapshotCount ?? 0"
      :calculated-count="historyQuery.data.value?.calculatedCount"
      :available-from="historyQuery.data.value?.availableFrom"
      :snapshot-interval-minutes="historyQuery.data.value?.snapshotIntervalMinutes"
      :provider="provider"
      :external="externalSparkline"
      :history-pending="historyQuery.isPending.value"
    >
      <template #actions>
        <LayoutCustomizer page="dashboard" />
      </template>
    </DashboardControls>

    <UContainer class="space-y-6 py-6 lg:space-y-8 lg:py-8">
      <h1 class="sr-only">
        {{ t('market.title') }}
      </h1>

      <UAlert
        v-if="showRateLimitBanner"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :title="t('market.rateLimitTitle')"
        :description="rateLimitHint ?? undefined"
      />

      <UAlert
        v-else-if="exchangeQuery.isError.value && rateLimitHint"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="t('market.exchangeErrorTitle')"
        :description="rateLimitHint"
      />

      <UAlert
        v-if="isEmptyPayload && !exchangeQuery.isLoading.value"
        color="info"
        variant="subtle"
        icon="i-lucide-info"
        :title="t('market.emptyTitle')"
        :description="isTrackedType ? t('market.emptyDescriptionTracked') : t('market.emptyDescription', { provider })"
      />

      <UAlert
        v-if="failedTypes.length"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :title="t('dashboard.failedTitle')"
        :description="t('dashboard.failedTypes', { categories: failedTypes.map(value => t(`categories.${value}`)).join(', ') })"
      />

      <DashboardStats
        v-if="!isHidden('dashboard', 'stats')"
        v-model:stat-currency-ids="statCurrencyIds"
        layout-page="dashboard"
        :items="stats"
        :currency-options="currencyOptions"
        :item-picker="allCategories ? cardPicker : undefined"
        :selected-items="visibleCards"
        :target-name="targetName"
        :target-amount="rateAmount"
        :invert-rate="invertRate"
        :link-for="currencyLink"
      />

      <DashboardTradeRecommendation
        v-if="tradeRecommendation && !isHidden('dashboard', 'recommendation')"
        layout-page="dashboard"
        :recommendation="tradeRecommendation"
        :range="range"
        :invert-rate="invertRate"
        :link-for="currencyLink"
      />

      <DashboardStableItems
        v-if="stability && !isHidden('dashboard', 'stability')"
        layout-page="dashboard"
        :stability="stability"
        :target-id="targetId"
        :link-for="stabilityLink"
      />

      <DashboardMovers
        v-if="!isHidden('dashboard', 'movers')"
        v-model:liquid-only="moversLiquidOnly"
        v-model:hide-outliers="moversHideOutliers"
        :outlier-check="moversOutlierCheck"
        layout-page="dashboard"
        :movers="movers"
        :range="range"
        :external="externalSparkline"
        :all-categories="allCategories"
        :invert-rate="invertRate"
        :target-name="targetName"
        :target-amount="rateAmount"
        :provider="provider"
        :window="moversWindow"
        :loading="moversLoading"
        :link-for="currencyLink"
      />

      <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <DashboardChartSection
          v-model:log-scale="logScale"
          v-model:percent-view="percentView"
          v-model:interval="chartInterval"
          allow-percent
          :series="displaySeries"
          :range="range"
          :target-name="targetName"
          :target-amount="rateAmount"
          :provider="provider"
          :tracked="isTrackedType"
          :external="externalSparkline"
          :sparkline-window-hours="sparklineWindowHours"
          :snapshot-interval-minutes="historyQuery.data.value?.snapshotIntervalMinutes"
          :data-start="historySince"
          :display-unit="displayUnit"
          :invert-rate="invertRate"
          :demo-mode="demoMode"
          :demo-preparing="demoMode && historyQuery.isLoading.value"
          :loading="chartLoading"
          :extreme-selected="extremeSelected"
          :wide-spread="wideSpread"
          :source-note="sourceNote"
          :volume-unit="primaryCurrencyName"
          :line-by-id="lineById"
          layout-page="dashboard"
        />

        <DashboardCurrencyPicker
          v-model:selected-ids="selectedIds"
          :series="displaySeries"
          :target-name="targetName"
          :invert-rate="invertRate"
          :currency-options="currencyOptions"
          :line-by-id="lineById"
          :available-id-set="availableIdSet"
          :exchange-loading="exchangeQuery.isLoading.value"
          :mini-link="miniLink"
          :item-picker="allCategories ? picker : undefined"
          :items="allCategories ? visibleItems : undefined"
          :loading-types="loadingTypes"
          @select-defaults="selectDefaults"
          @clear="clearSelection"
          @toggle="toggleCurrency"
        />
      </div>

      <DashboardCurrencyTable
        v-if="!isHidden('dashboard', 'table')"
        v-model:invert-rate="invertRate"
        layout-page="dashboard"
        :series="displaySeries"
        :target-name="targetName"
        :target-amount="rateAmount"
        :range="range"
        :target="targetLine"
        :volume-unit="primaryCurrencyName"
        :show-category="allCategories"
        :loading="exchangeQuery.isLoading.value"
        :link-for="currencyLink"
      />

      <LayoutHiddenNotice page="dashboard" />
    </UContainer>
  </div>
</template>
