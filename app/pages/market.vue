<script setup lang="ts">
import { isGggPriceSource } from '~/utils/priceSource'
import type { ExchangeType, MarketCategoryInfo } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { useMarketTablePage } from '~/composables/useMarketTablePage'
import { currencyDetailLink } from '~/utils/routes'
import type { MarketRow } from '~/utils/marketTable'
import { formatShortDateTime } from '~/utils/dateTime'

const { t, locale } = useI18n()

const marketTable = useTemplateRef<{ availableColumns: string[] }>('marketTable')
const columnLabels = computed(() => ({
  category: t('layout.columnNames.category'),
  price: t('layout.columnNames.price'),
  change: t('layout.columnNames.change'),
  volume: t('layout.columnNames.volume'),
  gggVolume: t('layout.columnNames.gggVolume'),
  gggStock: t('layout.columnNames.gggStock'),
  gggSwing: t('layout.columnNames.gggSwing'),
  listings: t('layout.columnNames.listings')
}))

const {
  league,
  scope,
  allMode,
  singleType,
  range,
  invertRate,
  typicalTargetId,
  search,
  liquidOnly,
  categoryFilter,
  toggleCategory,
  page,
  pageSize,
  rows,
  filtered,
  breadth,
  loading,
  error,
  externalSparkline,
  snapshotWindow,
  categoryInfos,
  availableCategories,
  allAvailable,
  marketChecked,
  intervalMinutes,
  targetName,
  targetImage,
  targetOptions,
  leagueOptions,
  scopeOptions,
  rangeOptions,
  fetchedAt,
  leaguesQuery,
  exchangeProvider,
  sourceName,
  exchangeCacheMinutes
} = useMarketTablePage()

const darkScope = 'dark'
const fieldLabel = 'mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase'

function formatTime(ts: number): string {
  return formatShortDateTime(ts, locale.value)
}

const scopeLabel = computed(() => allMode.value
  ? t('marketTable.allCategoriesTitle')
  : t(`categories.${singleType.value}`))

const changeHeader = computed(() => range.value === 'all'
  ? t('table.columns.allTimeChange')
  : t('table.columns.rangeChange', { range: range.value }))

const unitLabel = computed(() => invertRate.value
  ? t('marketTable.unitInverted', { target: targetName.value })
  : t('marketTable.unit', { target: targetName.value }))

const unavailableCategories = computed(() => categoryInfos.value.filter(info => info.status !== 'ok' || info.itemCount === 0))

function statusText(info: MarketCategoryInfo): string {
  if (info.status === 'stale' && info.latestAt) return t('marketTable.statusStale', { time: formatTime(info.latestAt) })
  if (info.status === 'untracked') return t('marketTable.statusUntracked')
  return t('marketTable.statusEmpty')
}

function chipTooltip(info: MarketCategoryInfo): string {
  return t('marketTable.chipTooltip', {
    count: info.itemCount,
    time: info.latestAt ? formatTime(info.latestAt) : '–'
  })
}

const allUnavailableHint = computed(() => marketChecked.value && !allAvailable.value)

const priceSource = computed(() => {
  if (allMode.value) {
    return intervalMinutes.value
      ? t('marketTable.sourcePricesAll', { minutes: intervalMinutes.value })
      : t('marketTable.sourcePricesAllGeneric')
  }
  if (singleType.value === TRACKED_ITEMS_TYPE) return t('marketTable.sourcePricesTracked')
  if (isGggPriceSource(sourceName.value)) return t('marketTable.sourcePricesGgg')
  return t('marketTable.sourcePricesLive', { provider: sourceName.value, minutes: exchangeCacheMinutes.value })
})

const changeSource = computed(() => {
  if (externalSparkline.value) return t('marketTable.sourceChangeExternal', { provider: exchangeProvider.value })
  const window = snapshotWindow.value
  if (!window?.from) return t('marketTable.sourceChangeEmpty')
  return t('marketTable.sourceChangeSnapshots', { from: formatTime(window.from), to: formatTime(window.to) })
})

const oldestSnapshotNote = computed(() => {
  const window = snapshotWindow.value
  if (!allMode.value || !window || window.oldestLatest === window.to) return null
  return t('marketTable.sourceOldest', { time: formatTime(window.oldestLatest) })
})

const noChangeData = computed(() => !loading.value
  && !externalSparkline.value
  && rows.value.length > 0
  && rows.value.every(row => row.change === undefined))

function linkFor(row: MarketRow) {
  return currencyDetailLink(row.id, {
    league: league.value,
    type: row.type,
    target: typicalTargetId.value,
    range: range.value
  })
}

function isFiltered(type: ExchangeType): boolean {
  return categoryFilter.value.includes(type)
}

useSeoMeta({
  title: () => t('meta.marketTableTitle'),
  description: () => t('meta.marketTableDescription')
})
</script>

<template>
  <div>
    <section
      :class="darkScope"
      class="border-b border-(--cabinet-rule) bg-(--cabinet-lining) text-default"
    >
      <UContainer class="flex flex-col gap-5 py-6">
        <div class="max-w-2xl space-y-1.5">
          <h1 class="font-condensed text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">
            {{ t('marketTable.title') }}
          </h1>
          <p class="layout-hint text-sm leading-6 text-muted">
            {{ t('marketTable.subtitle') }}
          </p>
        </div>
        <div class="grid gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-[minmax(0,14rem)_minmax(0,16rem)_minmax(0,12rem)_auto_auto] xl:items-end">
          <div>
            <label :class="fieldLabel">{{ t('filters.league') }}</label>
            <USelectMenu
              v-model="league"
              :items="leagueOptions"
              value-key="value"
              label-key="label"
              :loading="leaguesQuery.isLoading.value"
              :placeholder="t('filters.selectLeague')"
              class="w-full"
            />
          </div>
          <div>
            <label :class="fieldLabel">{{ t('marketMap.category') }}</label>
            <USelectMenu
              v-model="scope"
              :items="scopeOptions"
              value-key="value"
              label-key="label"
              class="w-full"
            />
            <p
              v-if="allUnavailableHint"
              class="mt-1 text-[11px] leading-4 text-dimmed"
            >
              {{ t('marketTable.allUnavailable') }}
            </p>
          </div>
          <div>
            <label :class="fieldLabel">{{ t('filters.valueShownIn') }}</label>
            <USelectMenu
              v-model="typicalTargetId"
              :items="targetOptions"
              value-key="value"
              label-key="label"
              :avatar="{ src: targetImage, alt: targetName }"
              :search-input="false"
              class="w-full"
            />
          </div>
          <div>
            <span :class="fieldLabel">{{ t('filters.timeRange') }}</span>
            <DashboardRangeSelect
              v-model="range"
              :options="rangeOptions"
              :label="t('filters.timeRange')"
            />
          </div>
          <DashboardRateDirectionSwitch
            v-model="invertRate"
            class="pb-1.5"
            :target-name="targetName"
            :target-image="targetImage"
          />
        </div>
      </UContainer>
    </section>

    <UContainer class="space-y-6 py-6 lg:py-8">
      <section class="min-w-0 border border-default bg-elevated">
        <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-default px-4 py-3 sm:px-5">
          <div class="flex min-w-0 flex-col gap-0.5">
            <div class="flex flex-wrap items-baseline gap-x-2">
              <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
                {{ scopeLabel }}
              </h2>
              <span
                v-if="filtered.rows.length"
                class="text-xs text-dimmed"
              >{{ t('marketTable.itemCount', { count: filtered.rows.length }) }}</span>
              <span
                v-if="filtered.rows.length"
                class="text-xs tabular-nums"
              >
                <span class="text-success">▲ {{ breadth.up }}</span>
                <span class="ml-2 text-error">▼ {{ breadth.down }}</span>
                <span class="ml-2 text-muted">● {{ breadth.flat }}</span>
              </span>
            </div>
            <span class="text-xs text-muted">{{ unitLabel }}</span>
          </div>
          <div class="flex w-full flex-wrap items-center gap-3 sm:ml-auto sm:w-auto">
            <UTooltip :text="t('marketTable.liquidHint')">
              <label class="inline-flex cursor-pointer items-center gap-2 text-xs text-muted select-none">
                <USwitch
                  v-model="liquidOnly"
                  size="xs"
                />
                <span>{{ t('marketTable.liquidOnly') }}</span>
              </label>
            </UTooltip>
            <UInput
              v-model="search"
              icon="i-lucide-search"
              :placeholder="t('marketTable.searchPlaceholder')"
              size="sm"
              class="w-full sm:w-64"
            />
            <LayoutColumnMenu
              table="market"
              :labels="columnLabels"
              :available="marketTable?.availableColumns"
            />
          </div>
        </header>

        <div
          v-if="allMode && availableCategories.length"
          class="flex flex-wrap items-center gap-1.5 border-b border-default px-4 py-2.5 sm:px-5"
        >
          <UButton
            size="xs"
            :variant="categoryFilter.length ? 'ghost' : 'soft'"
            :color="categoryFilter.length ? 'neutral' : 'primary'"
            :label="t('marketTable.filterAll')"
            @click="categoryFilter = []"
          />
          <UTooltip
            v-for="info in availableCategories"
            :key="info.type"
            :text="chipTooltip(info)"
          >
            <UButton
              size="xs"
              :variant="isFiltered(info.type) ? 'soft' : 'ghost'"
              :color="isFiltered(info.type) ? 'primary' : 'neutral'"
              :aria-pressed="isFiltered(info.type)"
              @click="toggleCategory(info.type)"
            >
              {{ t(`categories.${info.type}`) }}
              <span class="text-dimmed tabular-nums">{{ info.itemCount }}</span>
            </UButton>
          </UTooltip>
          <UPopover
            v-if="unavailableCategories.length"
            :content="{ align: 'end' }"
          >
            <UButton
              size="xs"
              variant="ghost"
              color="neutral"
              icon="i-lucide-circle-slash"
              class="text-dimmed sm:ml-auto"
              :label="t('marketTable.notIncluded', { count: unavailableCategories.length })"
            />
            <template #content>
              <div class="max-w-sm space-y-2 p-3">
                <p class="text-xs font-semibold text-highlighted">
                  {{ t('marketTable.notIncludedTitle') }}
                </p>
                <ul class="space-y-1">
                  <li
                    v-for="info in unavailableCategories"
                    :key="info.type"
                    class="flex items-baseline justify-between gap-4 text-xs"
                  >
                    <span class="text-toned">{{ t(`categories.${info.type}`) }}</span>
                    <span
                      class="text-right"
                      :class="info.status === 'stale' ? 'text-warning' : 'text-dimmed'"
                    >{{ statusText(info) }}</span>
                  </li>
                </ul>
                <p class="text-[11px] leading-4 text-dimmed">
                  {{ t('marketTable.notIncludedHint') }}
                </p>
              </div>
            </template>
          </UPopover>
        </div>

        <div
          v-if="noChangeData || (error && !rows.length)"
          class="space-y-3 px-4 pt-3 sm:px-5"
        >
          <UAlert
            v-if="error && !rows.length"
            color="error"
            variant="subtle"
            icon="i-lucide-cloud-off"
            :title="t('errors.loadFailed')"
          />
          <UAlert
            v-if="noChangeData"
            color="neutral"
            variant="subtle"
            icon="i-lucide-database"
            :title="t('marketMap.noSnapshotsTitle')"
            :description="t('marketTable.noSnapshotsDescription')"
          />
        </div>

        <DashboardMarketTable
          ref="marketTable"
          v-model:page="page"
          v-model:page-size="pageSize"
          :rows="filtered.rows"
          :all-mode="allMode"
          :target-name="targetName"
          :target-image="targetImage"
          :invert="invertRate"
          :change-header="changeHeader"
          :loading="loading"
          :link-for="linkFor"
          :column-labels="columnLabels"
        />

        <div class="layout-hint space-y-0.5 border-t border-default px-4 py-3 text-[11px] leading-5 text-dimmed sm:px-5">
          <p>{{ priceSource }}</p>
          <p>{{ changeSource }}</p>
          <p v-if="filtered.rows.some(row => row.conversion)">
            {{ t('conversion.legend', { target: targetName }) }}
          </p>
          <p v-if="oldestSnapshotNote">
            {{ oldestSnapshotNote }}
          </p>
          <p v-if="filtered.hiddenIlliquid">
            {{ t('marketTable.hiddenIlliquid', { count: filtered.hiddenIlliquid }) }}
          </p>
          <p v-if="fetchedAt">
            {{ t('marketMap.fetchedAt', { time: formatTime(fetchedAt) }) }}
          </p>
        </div>
      </section>
    </UContainer>
  </div>
</template>
