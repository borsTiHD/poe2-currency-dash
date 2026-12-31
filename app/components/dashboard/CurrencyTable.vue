<script setup lang="ts">
import type { CurrencySeries } from '~~/shared/types/poe'
import { changeClass, formatChange, formatCompact, formatRate, formatRateDisplay, formatTargetAmount } from '~/utils/rates'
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
  /** Names the category of each item (selection over all categories). */
  showCategory?: boolean
  linkFor: (id: string) => { path: string, query: Record<string, string> }
}>()

const { t } = useI18n()
const invertRate = defineModel<boolean>('invertRate', { required: true })

const container = useTemplateRef<HTMLElement>('container')
const width = useElementWidth(container)
const { q, sorting, table, pageRows, showListings, droppedColumns, compact } = useCurrencyTable(toRef(props, 'series'), toRef(props, 'range'), width)
const nameWidth = computed(() => {
  if (compact.value) return width.value < 340 ? 'w-20' : 'w-24'
  return 'max-w-60'
})
const cellPadding = computed(() => compact.value
  ? 'px-1.5 first:pl-3 last:pr-3'
  : 'px-2.5 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5')
const columnLabels = computed(() => ({
  price: t('layout.columnNames.price'),
  comparison: t('layout.columnNames.comparison'),
  change: t('layout.columnNames.change'),
  volume: showListings.value ? t('layout.columnNames.listings') : t('layout.columnNames.volume')
}))

const hints = computed(() => ({
  volume: showListings.value
    ? undefined
    : props.volumeUnit ? t('table.volumeHint', { unit: props.volumeUnit }) : t('table.volumeHintGeneric')
}))

const { highlightedId, highlight } = useHighlightedCurrency()
const RIGHT_ALIGNED = new Set(['price', 'change', 'volume'])

function subtitle(row: CurrencyTableRow): string {
  if (!props.showCategory) return row.baseType ?? row.id
  return [t(`categories.${row.type}`), row.baseType !== row.name ? row.baseType : null].filter(Boolean).join(' · ')
}

function unitsFor(row: CurrencyTableRow) {
  const item = { name: row.name, image: row.image }
  const target = { name: props.targetName, image: props.target?.image }
  return invertRate.value ? { unit: item, per: target } : { unit: target, per: item }
}

function inverseRate(row: CurrencyTableRow): string | null {
  return formatRateDisplay(row.price) === '<0.1' ? formatRate((invertRate.value ? amount.value : 1) / row.price) : null
}

const hasConverted = computed(() => !props.loading && props.series.some(series => series.conversion))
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

    <div
      ref="container"
      class="overflow-x-auto"
    >
      <table class="min-w-full text-sm">
        <TableHead
          :header-groups="table.getHeaderGroups()"
          :sorting="sorting"
          :right-aligned="RIGHT_ALIGNED"
          :padding="cellPadding"
          :compact="compact"
          :hints="hints"
        />

        <tbody class="divide-y divide-(--ui-border-muted)">
          <TablePlaceholder
            v-if="loading || !pageRows.length"
            :colspan="table.getAllLeafColumns().length || 5"
            :loading="loading"
            :loading-text="t('table.loading')"
            :empty-title="t('table.emptyTitle')"
            :empty-description="t('table.emptyDescription')"
          />

          <tr
            v-for="row in pageRows"
            :key="row.id"
            class="relative cursor-pointer transition-colors hover:bg-muted"
            :class="highlightedId === row.original.id ? 'bg-primary/8' : ''"
            @mouseenter="highlight(row.original.id)"
            @mouseleave="highlight(null)"
          >
            <td
              v-for="cell in row.getAllCells()"
              :key="cell.id"
              class="py-2.5 align-middle whitespace-nowrap"
              :class="[cellPadding, RIGHT_ALIGNED.has(cell.column.id) ? 'text-right' : '']"
            >
              <TableNameCell
                v-if="cell.column.id === 'name'"
                :name="row.original.name"
                :image="row.original.image"
                :to="linkFor(row.original.id)"
                row-link
                :item="row.original"
                :trade-url="row.original.tradeUrl"
                :name-width="nameWidth"
                :compact="compact"
                @focus="highlight(row.original.id)"
                @blur="highlight(null)"
              >
                <p
                  class="truncate text-[11px] text-dimmed"
                  :class="row.original.baseType || showCategory ? '' : 'font-mono'"
                >
                  {{ subtitle(row.original) }}
                </p>
              </TableNameCell>

              <template v-else-if="cell.column.id === 'price'">
                <ConvertedMark
                  :conversion="row.original.conversion"
                  :item-name="row.original.name"
                  :target-name="targetName"
                  :invert="invertRate"
                  :amount="amount"
                  class="mr-1"
                />
                <span class="font-semibold text-highlighted">{{ formatRateDisplay(row.original.price) }}</span>
                <DashboardCurrencyUnit
                  v-bind="unitsFor(row.original).unit"
                  class="ml-1.5"
                />
                <GoldFee
                  v-if="!compact"
                  :trades="[invertRate
                    ? { give: { name: row.original.name, amount: row.original.price }, get: { name: targetName, amount } }
                    : { give: { name: targetName, amount: row.original.price }, get: { name: row.original.name, amount: 1 } }]"
                  class="ml-1.5 align-middle"
                />
                <span
                  v-if="inverseRate(row.original)"
                  class="block text-[11px] text-muted tabular-nums"
                >
                  1 <DashboardCurrencyUnit v-bind="unitsFor(row.original).unit" />
                  = {{ inverseRate(row.original) }}
                  <DashboardCurrencyUnit v-bind="unitsFor(row.original).per" />
                </span>
              </template>

              <template v-else-if="cell.column.id === 'comparison'">
                <div class="pointer-events-none relative z-10 flex items-center gap-1.5">
                  <span class="text-xs text-dimmed">{{ formatTargetAmount(conversionPair(row.original).from.amount) }}</span>
                  <UTooltip :text="conversionPair(row.original).from.name">
                    <span class="pointer-events-auto inline-flex size-6 shrink-0 items-center justify-center">
                      <ItemIcon
                        v-if="conversionPair(row.original).from.image"
                        :src="conversionPair(row.original).from.image"
                        :alt="conversionPair(row.original).from.name"
                        class="size-5 object-contain"
                        loading="lazy"
                      />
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
                      <ItemIcon
                        v-if="conversionPair(row.original).to.image"
                        :src="conversionPair(row.original).to.image"
                        :alt="conversionPair(row.original).to.name"
                        class="size-5 object-contain"
                        loading="lazy"
                      />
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
                <div class="flex items-center justify-end gap-3">
                  <DashboardSparkline
                    v-if="!compact"
                    :values="row.original.sparkline"
                    :positive="(row.original.change ?? 0) >= 0"
                  />
                  <span
                    class="min-w-16 font-semibold tabular-nums"
                    :class="changeClass(row.original.change)"
                  >
                    {{ formatChange(row.original.change) }}
                  </span>
                </div>
              </template>

              <template v-else-if="cell.column.id === 'volume'">
                <span class="text-toned">{{ formatCompact(row.original.volume) }}</span>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <LayoutColumnsDropped
      :columns="droppedColumns"
      :labels="columnLabels"
      has-menu
    />
    <p
      v-if="hasConverted"
      class="layout-hint border-t border-default px-4 py-2.5 text-[11px] leading-5 text-dimmed sm:px-5"
    >
      {{ t('conversion.legend', { target: targetName }) }}
    </p>
  </section>
</template>
