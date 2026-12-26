<script setup lang="ts">
import type { ExchangeType } from '~~/shared/types/poe'
import { usePortfolioPage } from '~/composables/usePortfolioPage'
import type { StashImportResult } from '~/composables/useStashImport'
import { useStashTabs } from '~/composables/useStashTabs'
import { currencyDetailLink } from '~/utils/routes'
import { formatChange, formatCompact, formatRateDisplay } from '~/utils/rates'
import {
  MAX_PORTFOLIO_CATEGORIES,
  MAX_PORTFOLIO_POSITIONS,
  buildPortfolioExport,
  normalizeAmount,
  parsePortfolioImport,
  type PortfolioAddResult,
  type PortfolioDrop,
  type PortfolioRow
} from '~/utils/portfolio'

const { t, locale } = useI18n()
const toast = useToast()
const stashTabs = useStashTabs()

const {
  league,
  range,
  sort,
  typicalTargetId,
  portfolio,
  types,
  rows,
  valuation,
  drops,
  exchangesLoading,
  history,
  historyChange,
  historyLoading,
  historyError,
  pickerType,
  pickerOptions,
  pickerUsed,
  pickerLoading,
  pickerError,
  unsearchableTypes,
  rarityLabel,
  categoryOptions,
  targetName,
  targetImage,
  targetOptions,
  leagueOptions,
  rangeOptions,
  sortOptions,
  leaguesQuery
} = usePortfolioPage()

const darkScope = 'dark'
const fieldLabel = 'mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase'

const pickerId = ref<string | undefined>()
const pickerAmount = ref('')
const pickerSearch = ref('')
const FOCUS_RETURN_MS = 500
const itemSelect = useTemplateRef<{ triggerRef?: HTMLElement | null }>('itemSelect')
const amountInput = useTemplateRef<{ inputRef?: HTMLInputElement | null }>('amountInput')
const fileInput = ref<HTMLInputElement | null>(null)

watch(pickerType, () => {
  pickerId.value = undefined
})

const pickerOption = computed(() => pickerOptions.value.find(option => option.value === pickerId.value))
const canAdd = computed(() => Boolean(pickerOption.value) && normalizeAmount(pickerAmount.value) !== null && Boolean(league.value))

const pickerEmptyText = computed(() => {
  if (pickerLoading.value) return t('portfolio.itemsLoading')
  if (pickerError.value) return t('portfolio.itemsError')
  if (pickerSearch.value) return t('portfolio.itemsNoMatch', { term: pickerSearch.value })
  return t('portfolio.itemsEmpty')
})

const visibleOptions = computed(() => searchItems(pickerOptions.value, pickerSearch.value))

function onItemOpen(open: boolean) {
  if (open) pickerUsed.value = true
}

// The amount is what comes after picking an item. The closing menu hands the focus back to its button
// once its animation is done, so that late focus is passed on as well.
let amountFocusUntil = 0
watch(pickerId, async (id) => {
  if (!id) return
  amountFocusUntil = Date.now() + FOCUS_RETURN_MS
  await nextTick()
  amountInput.value?.inputRef?.focus()
})

function onItemFocus() {
  if (Date.now() < amountFocusUntil) amountInput.value?.inputRef?.focus()
}

/** Typing on the closed field starts the search right away. */
function onItemKeydown(event: KeyboardEvent) {
  if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey) return
  const trigger = event.currentTarget as HTMLElement | null
  if (!trigger || trigger.getAttribute('aria-expanded') === 'true') return
  event.preventDefault()
  trigger.click()
  // The menu clears its search while it opens; keys typed meanwhile already landed in it.
  setTimeout(() => {
    pickerSearch.value = event.key + pickerSearch.value
  }, 0)
}

function notify(result: PortfolioAddResult, name: string) {
  if (result === 'added') toast.add({ title: t('portfolio.toastAdded', { name }), color: 'success', icon: 'i-lucide-check' })
  else if (result === 'updated') toast.add({ title: t('portfolio.toastUpdated', { name }), color: 'success', icon: 'i-lucide-check' })
  else if (result === 'limitPositions') toast.add({ title: t('portfolio.limitPositions', { max: MAX_PORTFOLIO_POSITIONS }), color: 'warning', icon: 'i-lucide-triangle-alert' })
  else if (result === 'limitCategories') toast.add({ title: t('portfolio.limitCategories', { max: MAX_PORTFOLIO_CATEGORIES }), color: 'warning', icon: 'i-lucide-triangle-alert' })
}

function addPosition() {
  const option = pickerOption.value
  const amount = normalizeAmount(pickerAmount.value)
  if (!option || amount === null) return
  const result = portfolio.upsert({ type: option.itemType, id: option.itemId, amount, name: option.label, image: option.image })
  notify(result, option.label)
  if (result === 'added' || result === 'updated') {
    pickerId.value = undefined
    pickerAmount.value = ''
    amountFocusUntil = 0
    itemSelect.value?.triggerRef?.focus()
  }
}

function updateAmount(row: PortfolioRow, value: string | number) {
  const amount = normalizeAmount(value)
  if (amount === null || amount === row.position.amount) return
  portfolio.upsert({ ...row.position, amount })
}

function exportPortfolio() {
  const blob = new Blob([buildPortfolioExport(league.value, portfolio.positions.value)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `portfolio-${league.value.replace(/[^\w-]+/g, '-').toLowerCase() || 'league'}.json`
  link.click()
  URL.revokeObjectURL(url)
}

async function importPortfolio(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size > 512 * 1024) {
    toast.add({ title: t('portfolio.importInvalid'), color: 'error', icon: 'i-lucide-circle-x' })
    return
  }
  const positions = parsePortfolioImport(await file.text())
  if (!positions?.length) {
    toast.add({ title: t('portfolio.importInvalid'), color: 'error', icon: 'i-lucide-circle-x' })
    return
  }
  portfolio.replace(positions)
  stashTabs.forgetLeague(league.value)
  toast.add({ title: t('portfolio.importDone', { count: positions.length, league: league.value }), color: 'success', icon: 'i-lucide-check' })
}

function applyStash({ positions, skipped, changes, tab, restoreTab }: StashImportResult) {
  const previous = portfolio.positions.value
  const target = league.value
  portfolio.replace(positions)
  toast.add({
    title: t('portfolio.stash.done', { count: changes, tab: t(`portfolio.stash.tabs.${tab}`) }, changes),
    description: skipped.length ? t('portfolio.stash.skipped', { names: listNames(skipped) }) : undefined,
    color: skipped.length ? 'warning' : 'success',
    icon: skipped.length ? 'i-lucide-triangle-alert' : 'i-lucide-check',
    actions: [{
      label: t('portfolio.stash.undo'),
      icon: 'i-lucide-undo-2',
      color: 'neutral',
      variant: 'outline',
      onClick: () => {
        if (league.value !== target) return
        portfolio.replace(previous)
        restoreTab()
      }
    }]
  })
}

/** Empties the portfolio; the remembered stash tabs belong to it. */
function clearPortfolio() {
  portfolio.clear()
  stashTabs.forgetLeague(league.value)
}

function linkFor(row: PortfolioRow) {
  return currencyDetailLink(row.position.id, {
    league: league.value,
    type: row.position.type,
    target: typicalTargetId.value,
    range: range.value
  })
}

function categoryLabel(type: ExchangeType): string {
  return t(`categories.${type}`)
}

function changeClass(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}

function formatShare(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  return `${(value * 100).toLocaleString(locale.value, { maximumFractionDigits: 1 })} %`
}

const MAX_LISTED_NAMES = 5

const dropByKey = computed(() => new Map((drops.value?.drops ?? []).map((drop): [string, PortfolioDrop] => [drop.key, drop])))
const strongDrops = computed(() => drops.value?.drops.filter(drop => drop.level === 'warning') ?? [])

function listNames(names: string[]): string {
  const listed = names.slice(0, MAX_LISTED_NAMES).join(', ')
  return names.length > MAX_LISTED_NAMES ? t('portfolio.namesMore', { names: listed, more: names.length - MAX_LISTED_NAMES }) : listed
}

const missingNames = computed(() => {
  const missing = new Set(history.value.missingKeys)
  return valuation.value.rows.filter(row => missing.has(row.key)).map(row => row.name)
})
const hasPositions = computed(() => portfolio.positions.value.length > 0)
const coveragePartial = computed(() => history.value.points.length > 0 && history.value.coveredShare < 0.999)

useSeoMeta({
  title: () => t('meta.portfolioTitle'),
  description: () => t('meta.portfolioDescription')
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
            {{ t('portfolio.title') }}
          </h1>
          <p class="layout-hint text-sm leading-6 text-muted">
            {{ t('portfolio.subtitle') }}
          </p>
        </div>
        <div class="grid gap-x-6 gap-y-4 md:grid-cols-3 xl:grid-cols-[minmax(0,16rem)_minmax(0,14rem)_auto]">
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
          </div>
        </div>
      </UContainer>
    </section>

    <UContainer class="space-y-6 py-6 lg:py-8">
      <section class="border border-default bg-elevated">
        <header class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-default px-4 py-3 sm:px-5">
          <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('portfolio.valueTitle') }}
          </h2>
          <span class="text-xs text-muted">{{ t('portfolio.valueSubtitle', { league }) }}</span>
        </header>
        <div class="space-y-4 p-4 sm:p-5">
          <div
            v-if="!portfolio.loaded.value || (hasPositions && exchangesLoading)"
            class="space-y-3"
          >
            <USkeleton class="h-10 w-56" />
            <USkeleton class="h-56 w-full" />
          </div>
          <p
            v-else-if="!hasPositions"
            class="text-sm text-muted"
          >
            {{ t('portfolio.valueEmpty') }}
          </p>
          <template v-else>
            <div class="flex flex-wrap items-end gap-x-8 gap-y-3">
              <div>
                <p class="text-xs text-muted">
                  {{ t('portfolio.total') }}
                </p>
                <p class="flex items-center gap-2 font-condensed text-3xl font-semibold text-highlighted tabular-nums">
                  {{ formatCompact(valuation.total) }}
                  <img
                    :src="targetImage"
                    :alt="targetName"
                    class="size-7 object-contain"
                  >
                  <span class="text-base font-normal text-muted">{{ targetName }}</span>
                </p>
              </div>
              <div>
                <p class="text-xs text-muted">
                  {{ t('portfolio.changeRange', { range: t(`portfolio.ranges.${range}`) }) }}
                </p>
                <p
                  class="text-xl font-semibold tabular-nums"
                  :class="changeClass(historyChange)"
                >
                  {{ formatChange(historyChange) }}
                </p>
              </div>
              <p class="text-xs text-muted">
                {{ t('portfolio.valuedCount', { valued: valuation.valuedCount, count: portfolio.positions.value.length }) }}
              </p>
            </div>

            <div
              v-if="drops && strongDrops.length"
              class="flex items-start gap-2.5 border border-error/40 bg-error/10 px-3 py-2.5"
            >
              <UIcon
                name="i-lucide-triangle-alert"
                class="mt-0.5 size-4 shrink-0 text-error"
              />
              <div class="min-w-0 space-y-0.5">
                <p class="text-sm font-medium text-highlighted">
                  {{ t('portfolio.dropsTitle', { count: strongDrops.length, total: portfolio.positions.value.length, share: formatShare(drops.share) }) }}
                </p>
                <p class="text-sm text-toned">
                  {{ listNames(strongDrops.map(drop => `${drop.name} (−${Math.round(drop.percent)} %)`)) }}
                </p>
                <p class="text-xs text-muted">
                  {{ t('portfolio.dropsHint') }}
                </p>
              </div>
            </div>

            <USkeleton
              v-if="historyLoading && !history.points.length"
              class="h-56 w-full"
            />
            <DashboardPortfolioValueChart
              v-else-if="history.points.length > 1"
              :points="history.points"
              :unit="targetName"
            />
            <UAlert
              v-else
              color="neutral"
              variant="subtle"
              icon="i-lucide-chart-no-axes-combined"
              :description="historyError ? t('portfolio.historyError') : t('portfolio.historyEmpty')"
            />

            <div class="space-y-1 text-xs text-muted">
              <p>{{ t('portfolio.historyNote') }}</p>
              <p v-if="coveragePartial">
                {{ t('portfolio.historyCoverage', { share: formatShare(history.coveredShare) }) }}
              </p>
              <p v-if="missingNames.length">
                {{ missingNames.length > 5
                  ? t('portfolio.historyMissingMore', { names: missingNames.slice(0, 5).join(', '), more: missingNames.length - 5 })
                  : t('portfolio.historyMissing', { names: missingNames.join(', ') }) }}
              </p>
              <p v-if="drops?.unchecked.length">
                {{ t('portfolio.dropsUnchecked', { names: listNames(drops.unchecked) }) }}
              </p>
            </div>
          </template>
        </div>
      </section>

      <section class="border border-default bg-elevated">
        <header class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-default px-4 py-3 sm:px-5">
          <div class="flex min-w-0 items-baseline gap-2">
            <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
              {{ t('portfolio.positionsTitle') }}
            </h2>
            <span class="text-xs text-dimmed">{{ portfolio.positions.value.length }} / {{ MAX_PORTFOLIO_POSITIONS }}</span>
            <span class="text-xs text-dimmed">· {{ t('watchlist.categoryCount', { count: types.length, max: MAX_PORTFOLIO_CATEGORIES }) }}</span>
          </div>
          <div class="flex flex-wrap items-center gap-2 sm:ml-auto">
            <USelect
              v-model="sort"
              :items="sortOptions"
              size="sm"
              class="w-40"
              :aria-label="t('portfolio.sortLabel')"
            />
            <PortfolioStashImport
              :league="league"
              :positions="portfolio.positions.value"
              @apply="applyStash"
            />
            <UButton
              color="neutral"
              variant="ghost"
              size="sm"
              icon="i-lucide-upload"
              :label="t('portfolio.import')"
              :disabled="!league"
              @click="fileInput?.click()"
            />
            <UButton
              color="neutral"
              variant="ghost"
              size="sm"
              icon="i-lucide-download"
              :label="t('portfolio.export')"
              :disabled="!hasPositions"
              @click="exportPortfolio"
            />
            <UButton
              v-if="hasPositions"
              color="neutral"
              variant="ghost"
              size="sm"
              icon="i-lucide-trash-2"
              :label="t('watchlist.clear')"
              @click="clearPortfolio"
            />
            <input
              ref="fileInput"
              type="file"
              accept="application/json,.json"
              class="hidden"
              @change="importPortfolio"
            >
          </div>
        </header>

        <form
          class="grid gap-3 border-b border-default px-4 py-4 sm:px-5 md:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_minmax(0,9rem)_auto] md:items-end"
          @submit.prevent="addPosition"
        >
          <div>
            <label :class="fieldLabel">{{ t('portfolio.item') }}</label>
            <USelectMenu
              ref="itemSelect"
              v-model="pickerId"
              v-model:search-term="pickerSearch"
              :items="visibleOptions"
              value-key="value"
              label-key="label"
              ignore-filter
              virtualize
              :loading="pickerLoading"
              :avatar="pickerOption?.avatar"
              :placeholder="t('portfolio.itemPlaceholder')"
              :search-input="{ placeholder: t('portfolio.itemSearch') }"
              class="w-full"
              @update:open="onItemOpen"
              @keydown="onItemKeydown"
              @focusin="onItemFocus"
            >
              <template #empty>
                {{ pickerEmptyText }}
              </template>
            </USelectMenu>
          </div>
          <div>
            <label :class="fieldLabel">{{ t('portfolio.categoryFilter') }}</label>
            <USelectMenu
              v-model="pickerType"
              :items="categoryOptions"
              value-key="value"
              label-key="label"
              class="w-full"
            />
          </div>
          <div>
            <label :class="fieldLabel">{{ t('portfolio.amount') }}</label>
            <UInput
              ref="amountInput"
              v-model="pickerAmount"
              type="number"
              min="0"
              step="any"
              inputmode="decimal"
              :placeholder="t('portfolio.amountPlaceholder')"
              class="w-full"
            />
          </div>
          <UButton
            type="submit"
            icon="i-lucide-plus"
            :label="t('portfolio.add')"
            :disabled="!canAdd"
          />
          <p
            v-if="unsearchableTypes.length"
            class="text-xs text-muted md:col-span-4"
          >
            {{ t('portfolio.unsearchable', { categories: listNames(unsearchableTypes.map(categoryLabel)) }) }}
          </p>
        </form>

        <div
          v-if="!portfolio.loaded.value"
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
          class="mx-auto max-w-md space-y-2 px-4 py-12 text-center"
        >
          <UIcon
            name="i-lucide-wallet"
            class="size-6 text-dimmed"
          />
          <p class="text-sm font-medium text-highlighted">
            {{ t('portfolio.emptyTitle') }}
          </p>
          <p class="text-xs text-muted">
            {{ t('portfolio.emptyDescription') }}
          </p>
        </div>

        <ul
          v-else
          class="divide-y divide-(--ui-border-muted)"
        >
          <li
            v-for="row in rows"
            :key="row.key"
            class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:flex-nowrap sm:px-5"
          >
            <img
              v-if="row.image"
              :src="row.image"
              :alt="row.name"
              class="size-7 shrink-0 object-contain"
              loading="lazy"
            >
            <UIcon
              v-else
              name="i-lucide-coins"
              class="size-5 shrink-0 text-dimmed"
            />
            <div class="min-w-0 flex-1 basis-48 sm:basis-0">
              <NuxtLink
                v-if="row.status === 'ok'"
                :to="linkFor(row)"
                class="block truncate text-sm font-medium text-highlighted hover:underline hover:decoration-primary"
              >
                {{ row.name }}
              </NuxtLink>
              <span
                v-else
                class="block truncate text-sm font-medium text-toned"
              >{{ row.name }}</span>
              <p class="truncate text-[11px] text-dimmed">
                {{ categoryLabel(row.position.type) }}<template v-if="row.hint && row.hint !== row.name">
                  · {{ row.hint }}
                </template><template v-if="rarityLabel(row.position)">
                  · {{ rarityLabel(row.position) }}
                </template>
              </p>
              <p
                v-if="dropByKey.get(row.key)"
                class="flex items-center gap-1 text-[11px]"
                :class="dropByKey.get(row.key)!.level === 'warning' ? 'font-semibold text-error' : 'text-toned'"
              >
                <UIcon
                  :name="dropByKey.get(row.key)!.level === 'warning' ? 'i-lucide-triangle-alert' : 'i-lucide-trending-down'"
                  class="size-3 shrink-0"
                  :class="dropByKey.get(row.key)!.level === 'warning' ? '' : 'text-warning'"
                />
                {{ t('portfolio.dropRow', { percent: Math.round(dropByKey.get(row.key)!.percent) }) }}
              </p>
            </div>

            <UInput
              :model-value="String(row.position.amount)"
              type="number"
              min="0"
              step="any"
              inputmode="decimal"
              size="sm"
              class="w-24 shrink-0"
              :aria-label="t('portfolio.amountFor', { name: row.name })"
              @change="updateAmount(row, ($event.target as HTMLInputElement).value)"
            />

            <template v-if="row.status === 'ok'">
              <span class="hidden w-28 shrink-0 text-right text-xs text-muted md:block">
                <ConvertedMark
                  :conversion="row.conversion"
                  :item-name="row.name"
                  :target-name="targetName"
                />
                {{ t('portfolio.unitValue', { value: formatRateDisplay(row.unitValue) }) }}
              </span>
              <span class="w-32 shrink-0 text-right whitespace-nowrap">
                <span class="font-semibold text-highlighted tabular-nums">{{ formatCompact(row.value) }}</span>
                <span class="ml-1 text-xs text-dimmed">{{ targetName }}</span>
              </span>
              <span class="hidden w-28 shrink-0 items-center gap-2 sm:flex">
                <span class="h-1.5 flex-1 bg-muted">
                  <span
                    class="block h-full bg-primary"
                    :style="{ width: `${Math.min(100, (row.share ?? 0) * 100)}%` }"
                  />
                </span>
                <span class="w-12 text-right text-xs text-muted tabular-nums">{{ formatShare(row.share) }}</span>
              </span>
            </template>
            <USkeleton
              v-else-if="row.status === 'loading'"
              class="h-5 w-60"
            />
            <span
              v-else
              class="text-xs text-muted"
            >
              {{ row.status === 'error' ? t('watchlist.statusError') : t('watchlist.statusMissing') }}
            </span>

            <UButton
              color="neutral"
              variant="ghost"
              size="xs"
              icon="i-lucide-x"
              class="ml-auto sm:ml-0"
              :aria-label="t('portfolio.remove', { name: row.name })"
              @click="portfolio.remove(row.position)"
            />
          </li>
        </ul>
      </section>
    </UContainer>
  </div>
</template>
