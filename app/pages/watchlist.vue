<script setup lang="ts">
import { useWatchlistPage } from '~/composables/useWatchlistPage'
import { currencyDetailLink } from '~/utils/routes'
import { buildMiniQuery } from '~/utils/miniView'
import { changeClass, formatChange, formatRateDisplay } from '~/utils/rates'
import { MAX_WATCHLIST_CATEGORIES, MAX_WATCHLIST_ENTRIES, type WatchlistRow } from '~/utils/watchlist'

const { t } = useI18n()

const {
  league,
  range,
  invertRate,
  typicalTargetId,
  sort,
  rows,
  notRecordedNote,
  mixedSourceNote,
  types,
  targetName,
  targetImage,
  leagueOptions,
  rangeOptions,
  sortOptions,
  leaguesQuery,
  watchlist
} = useWatchlistPage()

const unitLabel = computed(() => invertRate.value
  ? t('watchlist.unitInverted', { target: targetName.value })
  : t('watchlist.unit', { target: targetName.value }))

function categoryLabel(row: WatchlistRow): string {
  return t(`categories.${row.entry.type}`)
}

function linkFor(row: WatchlistRow) {
  return currencyDetailLink(row.entry.id, {
    league: league.value,
    type: row.entry.type,
    target: typicalTargetId.value,
    range: range.value
  })
}

const customSort = computed(() => sort.value === 'custom')

const miniLink = computed(() => ({
  path: '/mini',
  query: buildMiniQuery({
    watchlist: true,
    league: league.value,
    target: typicalTargetId.value,
    range: range.value,
    invert: invertRate.value
  })
}))

useSeoMeta({
  title: () => t('meta.watchlistTitle'),
  description: () => t('meta.watchlistDescription')
})
</script>

<template>
  <div>
    <LayoutPageHeader
      :title="t('watchlist.title')"
      :subtitle="t('watchlist.subtitle', { entries: MAX_WATCHLIST_ENTRIES, categories: MAX_WATCHLIST_CATEGORIES })"
    >
      <div class="grid gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-[minmax(0,16rem)_minmax(0,14rem)_auto_auto] xl:items-end">
        <FilterLeague
          v-model="league"
          :options="leagueOptions"
          :loading="leaguesQuery.isLoading.value"
        />
        <FilterTarget v-model="typicalTargetId" />
        <FilterRange
          v-model="range"
          :options="rangeOptions"
        >
          <p
            v-if="notRecordedNote"
            class="mt-2 flex max-w-80 items-start gap-1.5 text-xs leading-5 text-muted"
          >
            <UIcon
              name="i-lucide-database"
              class="mt-0.5 size-3.5 shrink-0 text-warning"
            />
            {{ notRecordedNote }}
          </p>
          <p
            v-if="mixedSourceNote"
            class="layout-hint mt-2 flex max-w-80 items-start gap-1.5 text-xs leading-5 text-muted"
          >
            <UIcon
              name="i-lucide-globe"
              class="mt-0.5 size-3.5 shrink-0 text-info"
            />
            {{ mixedSourceNote }}
          </p>
        </FilterRange>
        <DashboardRateDirectionSwitch
          v-model="invertRate"
          class="pb-1.5"
          :target-name="targetName"
          :target-image="targetImage"
        />
      </div>
    </LayoutPageHeader>

    <UContainer class="space-y-6 py-6 lg:py-8">
      <LayoutPanel header-class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <template #header>
          <div class="flex min-w-0 items-baseline gap-2">
            <LayoutPanelTitle>
              {{ t('watchlist.listTitle') }}
            </LayoutPanelTitle>
            <span class="text-xs text-dimmed">{{ rows.length }} / {{ MAX_WATCHLIST_ENTRIES }}</span>
            <span class="text-xs text-dimmed">· {{ t('watchlist.categoryCount', { count: types.length, max: MAX_WATCHLIST_CATEGORIES }) }}</span>
          </div>
          <span class="min-w-0 truncate text-xs text-muted">{{ unitLabel }}</span>
          <div class="flex flex-wrap items-center gap-2 sm:ml-auto">
            <USelect
              v-model="sort"
              :items="sortOptions"
              size="sm"
              class="w-44"
              :aria-label="t('watchlist.sortLabel')"
            />
            <UTooltip
              v-if="rows.length"
              :text="t('mini.openHint')"
            >
              <UButton
                color="neutral"
                variant="ghost"
                size="sm"
                icon="i-lucide-picture-in-picture-2"
                :label="t('mini.open')"
                :to="miniLink"
                target="_blank"
              />
            </UTooltip>
            <UButton
              v-if="rows.length"
              color="neutral"
              variant="ghost"
              size="sm"
              icon="i-lucide-trash-2"
              :label="t('watchlist.clear')"
              @click="watchlist.clear()"
            />
          </div>
        </template>

        <div
          v-if="!watchlist.loaded.value"
          class="space-y-2 px-4 py-4 sm:px-5"
        >
          <USkeleton
            v-for="row in 3"
            :key="row"
            class="h-8 w-full"
          />
        </div>

        <div
          v-else-if="!rows.length"
          class="mx-auto max-w-md space-y-2 px-4 py-14 text-center"
        >
          <UIcon
            name="i-lucide-star"
            class="size-6 text-dimmed"
          />
          <p class="text-sm font-medium text-highlighted">
            {{ t('watchlist.emptyTitle') }}
          </p>
          <p class="text-xs text-muted">
            {{ t('watchlist.emptyDescription') }}
          </p>
          <UButton
            to="/"
            color="primary"
            variant="outline"
            size="sm"
            icon="i-lucide-layout-grid"
            :label="t('header.marketOverview')"
          />
        </div>

        <ol
          v-else
          class="divide-y divide-(--ui-border-muted)"
        >
          <li
            v-for="(row, index) in rows"
            :key="row.key"
            class="relative flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted sm:px-5"
          >
            <ItemIcon
              v-if="row.image"
              :src="row.image"
              :alt="row.name"
              class="size-7 shrink-0 object-contain"
              loading="lazy"
            />
            <UIcon
              v-else
              name="i-lucide-coins"
              class="size-5 shrink-0 text-dimmed"
            />
            <div class="min-w-0 flex-1">
              <NuxtLink
                v-if="row.status === 'ok'"
                :to="linkFor(row)"
                class="line-clamp-2 text-sm font-medium text-highlighted sm:line-clamp-1 after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-primary focus-visible:outline-none focus-visible:after:outline-1 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary"
              >
                {{ row.name }}
              </NuxtLink>
              <span
                v-else
                class="line-clamp-2 text-sm font-medium text-toned sm:line-clamp-1"
              >{{ row.name }}</span>
              <p class="truncate text-[11px] text-dimmed">
                {{ categoryLabel(row) }}<template v-if="row.hint">
                  · {{ row.hint }}
                </template>
              </p>
            </div>

            <template v-if="row.status === 'ok'">
              <DashboardSparkline
                v-if="row.sparkline.length > 1"
                class="hidden sm:block"
                :values="row.sparkline"
                :positive="(row.change ?? 0) >= 0"
                :width="80"
                :height="24"
              />
              <div class="flex shrink-0 flex-col items-end sm:flex-row sm:items-center sm:gap-3">
                <span class="text-right whitespace-nowrap sm:w-44">
                  <ConvertedMark
                    :conversion="row.conversion"
                    :item-name="row.name"
                    :target-name="targetName"
                    :invert="invertRate"
                    class="mr-1"
                  />
                  <span class="font-semibold text-highlighted tabular-nums">{{ formatRateDisplay(row.rate) }}</span>
                  <template v-if="!invertRate">
                    <DashboardCurrencyUnit
                      :name="targetName"
                      :image="targetImage"
                      class="ml-1 sm:hidden"
                    />
                    <span class="ml-1 hidden text-xs text-dimmed sm:inline">{{ targetName }}</span>
                  </template>
                </span>
                <span
                  class="text-right text-sm font-semibold tabular-nums sm:w-16"
                  :class="changeClass(row.change)"
                >
                  {{ formatChange(row.change) }}
                </span>
              </div>
            </template>
            <USkeleton
              v-else-if="row.status === 'loading'"
              class="h-5 w-44"
            />
            <span
              v-else
              class="text-xs text-muted"
            >
              {{ row.status === 'error' ? t('watchlist.statusError') : t('watchlist.statusMissing') }}
            </span>

            <div class="relative z-10 flex shrink-0 items-center">
              <div
                v-if="customSort"
                class="flex flex-col sm:flex-row"
              >
                <UButton
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  icon="i-lucide-chevron-up"
                  :disabled="index === 0"
                  :aria-label="t('watchlist.moveUp', { name: row.name })"
                  @click="watchlist.move(row.key, -1)"
                />
                <UButton
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  icon="i-lucide-chevron-down"
                  :disabled="index === rows.length - 1"
                  :aria-label="t('watchlist.moveDown', { name: row.name })"
                  @click="watchlist.move(row.key, 1)"
                />
              </div>
              <DashboardWatchlistToggle
                :id="row.entry.id"
                :type="row.entry.type"
                :name="row.name"
                :image="row.image"
              />
            </div>
          </li>
        </ol>
        <p
          v-if="rows.some(row => row.conversion)"
          class="layout-hint border-t border-default px-4 py-2.5 text-[11px] leading-5 text-dimmed sm:px-5"
        >
          {{ t('conversion.legend', { target: targetName }) }}
        </p>
      </LayoutPanel>
    </UContainer>
  </div>
</template>
