<script setup lang="ts">
import { useWatchlistPage } from '~/composables/useWatchlistPage'
import { currencyDetailLink } from '~/utils/routes'
import { buildMiniQuery } from '~/utils/miniView'
import { formatChange, formatRateDisplay } from '~/utils/rates'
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
  targetOptions,
  leagueOptions,
  rangeOptions,
  sortOptions,
  leaguesQuery,
  watchlist
} = useWatchlistPage()

const darkScope = 'dark'
const fieldLabel = 'mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase'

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

function changeClass(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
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
    <section
      :class="darkScope"
      class="border-b border-(--cabinet-rule) bg-(--cabinet-lining) text-default"
    >
      <UContainer class="flex flex-col gap-5 py-6">
        <div class="max-w-2xl space-y-1.5">
          <h1 class="font-condensed text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">
            {{ t('watchlist.title') }}
          </h1>
          <p class="layout-hint text-sm leading-6 text-muted">
            {{ t('watchlist.subtitle', { entries: MAX_WATCHLIST_ENTRIES, categories: MAX_WATCHLIST_CATEGORIES }) }}
          </p>
        </div>
        <div class="grid gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-[minmax(0,16rem)_minmax(0,14rem)_auto_auto] xl:items-end">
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
      <section class="border border-default bg-elevated">
        <header class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-default px-4 py-3 sm:px-5">
          <div class="flex min-w-0 items-baseline gap-2">
            <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
              {{ t('watchlist.listTitle') }}
            </h2>
            <span class="text-xs text-dimmed">{{ rows.length }} / {{ MAX_WATCHLIST_ENTRIES }}</span>
            <span class="text-xs text-dimmed">· {{ t('watchlist.categoryCount', { count: types.length, max: MAX_WATCHLIST_CATEGORIES }) }}</span>
          </div>
          <span class="min-w-0 truncate text-xs text-muted">{{ unitLabel }}</span>
          <div class="flex items-center gap-2 sm:ml-auto">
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
        </header>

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
                class="block truncate text-sm font-medium text-highlighted after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-primary focus-visible:outline-none focus-visible:after:outline-1 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary"
              >
                {{ row.name }}
              </NuxtLink>
              <span
                v-else
                class="block truncate text-sm font-medium text-toned"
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
              <span class="w-44 shrink-0 text-right whitespace-nowrap">
                <ConvertedMark
                  :conversion="row.conversion"
                  :item-name="row.name"
                  :target-name="targetName"
                  :invert="invertRate"
                  class="mr-1"
                />
                <span class="font-semibold text-highlighted tabular-nums">{{ formatRateDisplay(row.rate) }}</span>
                <span class="ml-1 text-xs text-dimmed">{{ invertRate ? '' : targetName }}</span>
              </span>
              <span
                class="w-16 shrink-0 text-right text-sm font-semibold tabular-nums"
                :class="changeClass(row.change)"
              >
                {{ formatChange(row.change) }}
              </span>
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
              <template v-if="customSort">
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
              </template>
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
      </section>
    </UContainer>
  </div>
</template>
