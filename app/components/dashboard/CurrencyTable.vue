<script setup lang="ts">
import { FlexRender } from '@tanstack/vue-table'
import type { CurrencySeries } from '~~/shared/types/poe'
import { formatChange, formatCompact, formatRate } from '~/utils/rates'
import { useCurrencyTable, type CurrencyTableRow } from '~/composables/useCurrencyTable'
import type { RangeMode } from '~/composables/useDashboardSettings'

const props = defineProps<{
  series: CurrencySeries[]
  targetName: string
  range: RangeMode
  target?: { id: string, name: string, image?: string }
  volumeUnit?: string | null
  loading?: boolean
}>()

const invertRate = defineModel<boolean>('invertRate', { required: true })
const emit = defineEmits<{ open: [id: string] }>()

const seriesRef = toRef(props, 'series')
const rangeRef = toRef(props, 'range')
const volumeUnitRef = computed(() => props.volumeUnit ?? null)
const { q, sorting, table, sortIcon, ariaSort, showListings } = useCurrencyTable(seriesRef, rangeRef, volumeUnitRef)

const volumeHint = computed(() => {
  const unit = props.volumeUnit
  return unit
    ? `Traded market volume expressed in ${unit}, the data provider's primary reference currency. Use it as a relative liquidity indicator.`
    : 'Traded market volume expressed in the data provider\'s primary reference currency. Use it as a relative liquidity indicator.'
})

function changeColor(value: number | undefined): 'success' | 'error' | 'neutral' {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'neutral'
  return value > 0 ? 'success' : 'error'
}

function conversionPair(row: CurrencyTableRow) {
  const coin = { name: row.name, image: row.image }
  const target = { name: props.target?.name ?? props.targetName, image: props.target?.image }
  return invertRate.value ? { from: target, to: coin } : { from: coin, to: target }
}
</script>

<template>
  <UCard
    :ui="{
      root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated overflow-hidden',
      header: 'p-4 sm:p-5 border-b border-default/80 bg-elevated/30',
      body: 'p-0 sm:p-0'
    }"
  >
    <template #header>
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <h2 class="text-base font-semibold text-highlighted">
              Selected currencies
            </h2>
            <UBadge
              color="neutral"
              variant="outline"
              size="sm"
              class="tabular-nums text-dimmed"
            >
              {{ series.length }}
            </UBadge>
          </div>
          <p class="text-xs text-muted">
            <span v-if="invertRate">How many of each item per 1 {{ targetName }}.</span>
            <span v-else>Prices in {{ targetName }}.</span>
            <span v-if="showListings">Listing count is the number of current trade listings backing each price.</span>
            <span v-else>Traded volume is shown in {{ volumeUnit ?? 'the API reference currency' }}.</span>
          </p>
        </div>
        <div class="flex flex-row flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto sm:justify-end">
          <label class="inline-flex items-center gap-2 text-xs text-muted cursor-pointer select-none shrink-0">
            <USwitch
              v-model="invertRate"
              size="xs"
            />
            <span>{{ invertRate ? 'Per 1 target' : 'Per 1 currency' }}</span>
          </label>
          <UInput
            v-model="q"
            icon="i-lucide-search"
            placeholder="Filter currencies…"
            size="sm"
            class="w-full sm:w-64"
          />
        </div>
      </div>
    </template>

    <div class="overflow-x-auto">
      <table class="min-w-full text-sm">
        <thead class="bg-muted/20">
          <tr
            v-for="headerGroup in table.getHeaderGroups()"
            :key="headerGroup.id"
          >
            <th
              v-for="header in headerGroup.headers"
              :key="header.id"
              scope="col"
              class="px-4 sm:px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted whitespace-nowrap border-b border-default/80"
              :class="header.column.id === 'volume' ? 'text-right' : 'text-left'"
              :aria-sort="ariaSort(header.column.id)"
            >
              <button
                v-if="!header.isPlaceholder && header.column.getCanSort()"
                type="button"
                class="inline-flex items-center gap-1.5 hover:text-highlighted transition-colors rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                @click="header.column.toggleSorting()"
              >
                <FlexRender
                  :render="header.column.columnDef.header"
                  :props="header.getContext()"
                />
                <UIcon
                  :name="sortIcon(header.column.id)"
                  class="size-3.5 shrink-0"
                  :class="sorting.some(s => s.id === header.column.id) ? 'text-primary' : 'text-dimmed'"
                />
              </button>
              <template v-else-if="!header.isPlaceholder">
                <FlexRender
                  :render="header.column.columnDef.header"
                  :props="header.getContext()"
                />
              </template>
              <UTooltip
                v-if="header.column.id === 'volume' && !showListings"
                :text="volumeHint"
                :delay-duration="250"
              >
                <UIcon
                  name="i-lucide-info"
                  class="inline-block size-3.5 text-dimmed ml-1 align-text-bottom"
                />
              </UTooltip>
            </th>
          </tr>
        </thead>

        <tbody class="divide-y divide-default/70">
          <tr v-if="loading">
            <td
              :colspan="table.getVisibleLeafColumns().length || 5"
              class="px-4 sm:px-5 py-14 text-center text-sm text-muted"
            >
              <span class="inline-flex items-center gap-2">
                <UIcon
                  name="i-lucide-loader-circle"
                  class="size-4 animate-spin text-primary"
                />
                Loading currencies…
              </span>
            </td>
          </tr>

          <tr v-else-if="table.getRowModel().rows.length === 0">
            <td
              :colspan="table.getVisibleLeafColumns().length || 5"
              class="px-4 sm:px-5 py-14 text-center"
            >
              <div class="mx-auto max-w-sm space-y-1">
                <p class="text-sm font-medium text-highlighted">
                  No currencies to show
                </p>
                <p class="text-xs text-muted">
                  Pick a currency above or clear the filter to see results.
                </p>
              </div>
            </td>
          </tr>

          <tr
            v-for="row in table.getRowModel().rows"
            :key="row.id"
            class="cursor-pointer hover:bg-muted/30 transition-colors"
            @click="emit('open', row.original.id)"
          >
            <td
              v-for="cell in row.getVisibleCells()"
              :key="cell.id"
              class="px-4 sm:px-5 py-3 whitespace-nowrap align-middle"
              :class="cell.column.id === 'volume' ? 'text-right' : ''"
            >
              <template v-if="cell.column.id === 'name'">
                <div class="flex items-center gap-3 min-w-0">
                  <div class="flex size-8 items-center justify-center rounded-md bg-muted/50 ring-1 ring-default/70 shrink-0">
                    <img
                      v-if="row.original.image"
                      :src="row.original.image"
                      :alt="row.original.name"
                      class="size-5 object-contain"
                      loading="lazy"
                    >
                    <UIcon
                      v-else
                      name="i-lucide-coins"
                      class="size-4 text-dimmed"
                    />
                  </div>
                  <div class="min-w-0">
                    <button
                      type="button"
                      class="block max-w-full truncate text-left text-sm font-medium text-highlighted hover:underline cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      @click.stop="emit('open', row.original.id)"
                    >
                      {{ row.original.name }}
                    </button>
                    <p
                      class="text-[11px] text-dimmed truncate"
                      :class="row.original.baseType ? '' : 'font-mono'"
                    >
                      {{ row.original.baseType ?? row.original.id }}
                    </p>
                  </div>
                </div>
              </template>

              <template v-else-if="cell.column.id === 'price'">
                <div class="flex items-baseline gap-1.5">
                  <span class="font-semibold tabular-nums text-highlighted">{{ formatRate(row.original.price) }}</span>
                  <span class="text-dimmed text-xs">{{ invertRate ? row.original.name : targetName }}</span>
                </div>
              </template>

              <template v-else-if="cell.column.id === 'comparison'">
                <div class="flex items-center gap-1.5">
                  <span class="text-dimmed text-xs tabular-nums">1</span>
                  <UTooltip :text="conversionPair(row.original).from.name">
                    <span class="inline-flex size-6 items-center justify-center rounded-md bg-muted/50 ring-1 ring-default/70 shrink-0">
                      <img
                        v-if="conversionPair(row.original).from.image"
                        :src="conversionPair(row.original).from.image"
                        :alt="conversionPair(row.original).from.name"
                        class="size-4 object-contain"
                        loading="lazy"
                      >
                      <UIcon
                        v-else
                        name="i-lucide-coins"
                        class="size-3.5 text-dimmed"
                      />
                    </span>
                  </UTooltip>
                  <UIcon
                    name="i-lucide-arrow-left-right"
                    class="size-3.5 text-dimmed mx-0.5"
                  />
                  <span class="font-semibold tabular-nums text-highlighted">{{ formatRate(row.original.price) }}</span>
                  <UTooltip :text="conversionPair(row.original).to.name">
                    <span class="inline-flex size-6 items-center justify-center rounded-md bg-muted/50 ring-1 ring-default/70 shrink-0">
                      <img
                        v-if="conversionPair(row.original).to.image"
                        :src="conversionPair(row.original).to.image"
                        :alt="conversionPair(row.original).to.name"
                        class="size-4 object-contain"
                        loading="lazy"
                      >
                      <UIcon
                        v-else
                        name="i-lucide-coins"
                        class="size-3.5 text-dimmed"
                      />
                    </span>
                  </UTooltip>
                </div>
              </template>

              <template v-else-if="cell.column.id === 'change'">
                <div class="flex items-center justify-between gap-3 min-w-[170px]">
                  <UBadge
                    :color="changeColor(row.original.change)"
                    variant="subtle"
                    size="sm"
                    class="tabular-nums font-medium"
                  >
                    {{ formatChange(row.original.change) }}
                  </UBadge>
                  <DashboardSparkline
                    :values="row.original.sparkline"
                    :positive="(row.original.change ?? 0) >= 0"
                  />
                </div>
              </template>

              <template v-else-if="cell.column.id === 'volume'">
                <span class="tabular-nums text-muted">{{ formatCompact(row.original.volume) }}</span>
              </template>

              <template v-else>
                <FlexRender
                  :render="cell.column.columnDef.cell"
                  :props="cell.getContext()"
                />
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </UCard>
</template>
