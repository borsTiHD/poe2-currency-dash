<script setup lang="ts">
import { FlexRender } from '@tanstack/vue-table'
import type { CurrencySeries } from '~~/shared/types/poe'
import { formatChange, formatCompact, formatRate, formatRateDisplay, formatTargetAmount } from '~/utils/rates'
import { useCurrencyTable, type CurrencyTableRow } from '~/composables/useCurrencyTable'
import type { RangeMode } from '~/composables/useDashboardSettings'
import type { LayoutPage } from '~/utils/layoutSections'

const props = defineProps<{
  series: CurrencySeries[]
  layoutPage?: LayoutPage
  targetName: string
  targetAmount?: number
  range: RangeMode
  target?: { id: string, name: string, image?: string }
  volumeUnit?: string | null
  loading?: boolean
  linkFor: (id: string) => { path: string, query: Record<string, string> }
}>()

const { t } = useI18n()
const invertRate = defineModel<boolean>('invertRate', { required: true })

const seriesRef = toRef(props, 'series')
const rangeRef = toRef(props, 'range')
const volumeUnitRef = computed(() => props.volumeUnit ?? null)
const { q, sorting, table, sortIcon, ariaSort, showListings } = useCurrencyTable(seriesRef, rangeRef, volumeUnitRef)
const columnLabels = computed(() => ({
  price: t('layout.columnNames.price'),
  comparison: t('layout.columnNames.comparison'),
  change: t('layout.columnNames.change'),
  volume: showListings.value ? t('layout.columnNames.listings') : t('layout.columnNames.volume')
}))

const volumeHint = computed(() => {
  const unit = props.volumeUnit
  return unit ? t('table.volumeHint', { unit }) : t('table.volumeHintGeneric')
})

const { highlightedId, highlight } = useHighlightedCurrency()
const RIGHT_ALIGNED = new Set(['price', 'change', 'volume'])

function changeClass(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}

const amount = computed(() => props.targetAmount ?? 1)
const amountLabel = computed(() => formatTargetAmount(amount.value))

function conversionPair(row: CurrencyTableRow) {
  const coin = { name: row.name, image: row.image, amount: 1 }
  const target = { name: props.targetName, image: props.target?.image, amount: amount.value }
  return invertRate.value ? { from: target, to: coin } : { from: coin, to: target }
}
</script>

<template>
  <section class="min-w-0 border border-default bg-elevated">
    <header class="flex flex-col gap-3 border-b border-default px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div class="min-w-0 space-y-0.5">
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
          {{ t('table.title') }}
        </h2>
        <p class="layout-hint text-xs text-muted">
          <span v-if="invertRate">{{ t('table.invertNote', { amount: amountLabel, target: targetName }) }}</span>
          <span v-else>{{ t('table.pricesIn', { target: targetName }) }}</span>
          {{ ' ' }}
          <span v-if="showListings">{{ t('table.listingsNote') }}</span>
          <span v-else>{{ volumeUnit ? t('table.volumeNote', { unit: volumeUnit }) : t('table.volumeNoteGeneric') }}</span>
        </p>
      </div>
      <div class="flex w-full flex-row flex-wrap items-center gap-3 sm:w-auto sm:justify-end">
        <label class="inline-flex shrink-0 cursor-pointer items-center gap-2 text-xs text-muted select-none">
          <USwitch
            v-model="invertRate"
            size="xs"
          />
          <span>{{ invertRate ? t('table.perTarget') : t('table.perCurrency') }}</span>
        </label>
        <UInput
          v-model="q"
          icon="i-lucide-search"
          :placeholder="t('table.filterPlaceholder')"
          size="sm"
          class="w-full sm:w-64"
        />
        <LayoutColumnMenu
          table="currency"
          :labels="columnLabels"
        />
        <LayoutHideButton
          v-if="layoutPage"
          :page="layoutPage"
          section="table"
        />
      </div>
    </header>

    <div class="overflow-x-auto">
      <table class="min-w-full text-sm">
        <thead>
          <tr
            v-for="headerGroup in table.getHeaderGroups()"
            :key="headerGroup.id"
          >
            <th
              v-for="header in headerGroup.headers"
              :key="header.id"
              scope="col"
              class="border-b border-default px-4 py-2.5 font-condensed text-[11px] font-semibold tracking-[0.12em] whitespace-nowrap text-muted uppercase sm:px-5"
              :class="RIGHT_ALIGNED.has(header.column.id) ? 'text-right' : 'text-left'"
              :aria-sort="ariaSort(header.column.id)"
            >
              <button
                v-if="!header.isPlaceholder && header.column.getCanSort()"
                type="button"
                class="inline-flex items-center gap-1 uppercase transition-colors hover:text-highlighted"
                :class="sorting.some(s => s.id === header.column.id) ? 'text-highlighted' : ''"
                @click="header.column.toggleSorting()"
              >
                <FlexRender :header="header" />
                <UIcon
                  :name="sortIcon(header.column.id)"
                  class="size-3.5 shrink-0"
                  :class="sorting.some(s => s.id === header.column.id) ? 'text-primary' : 'text-dimmed'"
                />
              </button>
              <template v-else-if="!header.isPlaceholder">
                <FlexRender :header="header" />
              </template>
              <UTooltip
                v-if="header.column.id === 'volume' && !showListings"
                :text="volumeHint"
                :delay-duration="250"
              >
                <UIcon
                  name="i-lucide-info"
                  class="ml-1 inline-block size-3.5 align-text-bottom text-dimmed"
                />
              </UTooltip>
            </th>
          </tr>
        </thead>

        <tbody class="divide-y divide-(--ui-border-muted)">
          <tr v-if="loading">
            <td
              :colspan="table.getAllLeafColumns().length || 5"
              class="px-4 py-14 text-center text-sm text-muted sm:px-5"
            >
              <span class="inline-flex items-center gap-2">
                <UIcon
                  name="i-lucide-loader-circle"
                  class="size-4 animate-spin text-primary"
                />
                {{ t('table.loading') }}
              </span>
            </td>
          </tr>

          <tr v-else-if="table.getRowModel().rows.length === 0">
            <td
              :colspan="table.getAllLeafColumns().length || 5"
              class="px-4 py-14 text-center sm:px-5"
            >
              <div class="mx-auto max-w-sm space-y-1">
                <p class="text-sm font-medium text-highlighted">
                  {{ t('table.emptyTitle') }}
                </p>
                <p class="text-xs text-muted">
                  {{ t('table.emptyDescription') }}
                </p>
              </div>
            </td>
          </tr>

          <tr
            v-for="row in table.getRowModel().rows"
            :key="row.id"
            class="relative cursor-pointer transition-colors hover:bg-muted"
            :class="highlightedId === row.original.id ? 'bg-primary/8' : ''"
            @mouseenter="highlight(row.original.id)"
            @mouseleave="highlight(null)"
          >
            <td
              v-for="cell in row.getAllCells()"
              :key="cell.id"
              class="px-4 py-2.5 align-middle whitespace-nowrap sm:px-5"
              :class="RIGHT_ALIGNED.has(cell.column.id) ? 'text-right' : ''"
            >
              <template v-if="cell.column.id === 'name'">
                <div class="flex min-w-0 items-center gap-3">
                  <img
                    v-if="row.original.image"
                    :src="row.original.image"
                    :alt="row.original.name"
                    class="size-7 shrink-0 object-contain"
                    loading="lazy"
                  >
                  <UIcon
                    v-else
                    name="i-lucide-coins"
                    class="size-5 shrink-0 text-dimmed"
                  />
                  <div class="min-w-0">
                    <NuxtLink
                      :to="linkFor(row.original.id)"
                      class="block max-w-full truncate text-left text-sm font-medium text-highlighted after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-primary focus-visible:outline-none focus-visible:after:outline-1 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary"
                      @focus="highlight(row.original.id)"
                      @blur="highlight(null)"
                    >
                      {{ row.original.name }}
                    </NuxtLink>
                    <p
                      class="truncate text-[11px] text-dimmed"
                      :class="row.original.baseType ? '' : 'font-mono'"
                    >
                      {{ row.original.baseType ?? row.original.id }}
                    </p>
                  </div>
                  <DashboardWatchlistToggle
                    :id="row.original.id"
                    :type="row.original.type"
                    :name="row.original.name"
                    :image="row.original.image"
                  />
                  <UTooltip
                    v-if="row.original.tradeUrl"
                    :text="t('table.openTrade')"
                  >
                    <a
                      :href="row.original.tradeUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="relative z-10 ml-1 inline-flex shrink-0 text-dimmed hover:text-primary"
                      :aria-label="t('table.openTrade')"
                      @click.stop
                    >
                      <UIcon
                        name="i-lucide-external-link"
                        class="size-4"
                      />
                    </a>
                  </UTooltip>
                </div>
              </template>

              <template v-else-if="cell.column.id === 'price'">
                <span class="font-semibold text-highlighted">{{ formatRateDisplay(row.original.price) }}</span>
                <span class="ml-1.5 text-xs text-dimmed">{{ invertRate ? row.original.name : targetName }}</span>
                <GoldFee
                  :trades="[invertRate
                    ? { give: { name: row.original.name, amount: row.original.price }, get: { name: targetName, amount } }
                    : { give: { name: targetName, amount: row.original.price }, get: { name: row.original.name, amount: 1 } }]"
                  class="ml-1.5 align-middle"
                />
                <span
                  v-if="formatRateDisplay(row.original.price) === '<0.1'"
                  class="block text-[11px] text-muted"
                >{{ invertRate
                  ? t('stats.inverseHint', { from: row.original.name, value: formatRate(amount / row.original.price), to: targetName })
                  : t('stats.inverseHint', { from: targetName, value: formatRate(1 / row.original.price), to: row.original.name }) }}</span>
              </template>

              <template v-else-if="cell.column.id === 'comparison'">
                <div class="pointer-events-none relative z-10 flex items-center gap-1.5">
                  <span class="text-xs text-dimmed">{{ formatTargetAmount(conversionPair(row.original).from.amount) }}</span>
                  <UTooltip :text="conversionPair(row.original).from.name">
                    <span class="pointer-events-auto inline-flex size-6 shrink-0 items-center justify-center">
                      <img
                        v-if="conversionPair(row.original).from.image"
                        :src="conversionPair(row.original).from.image"
                        :alt="conversionPair(row.original).from.name"
                        class="size-5 object-contain"
                        loading="lazy"
                      >
                      <UIcon
                        v-else
                        name="i-lucide-coins"
                        class="size-4 text-dimmed"
                      />
                    </span>
                  </UTooltip>
                  <UIcon
                    name="i-lucide-arrow-left-right"
                    class="mx-0.5 size-3.5 text-primary"
                  />
                  <span class="font-semibold text-highlighted">{{ formatRateDisplay(row.original.price) }}</span>
                  <UTooltip :text="conversionPair(row.original).to.name">
                    <span class="pointer-events-auto inline-flex size-6 shrink-0 items-center justify-center">
                      <img
                        v-if="conversionPair(row.original).to.image"
                        :src="conversionPair(row.original).to.image"
                        :alt="conversionPair(row.original).to.name"
                        class="size-5 object-contain"
                        loading="lazy"
                      >
                      <UIcon
                        v-else
                        name="i-lucide-coins"
                        class="size-4 text-dimmed"
                      />
                    </span>
                  </UTooltip>
                </div>
              </template>

              <template v-else-if="cell.column.id === 'change'">
                <div class="flex min-w-[170px] items-center justify-end gap-3">
                  <DashboardSparkline
                    :values="row.original.sparkline"
                    :positive="(row.original.change ?? 0) >= 0"
                  />
                  <span
                    class="w-16 font-semibold"
                    :class="changeClass(row.original.change)"
                  >
                    {{ formatChange(row.original.change) }}
                  </span>
                </div>
              </template>

              <template v-else-if="cell.column.id === 'volume'">
                <span class="text-toned">{{ formatCompact(row.original.volume) }}</span>
              </template>

              <template v-else>
                <FlexRender :cell="cell" />
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
