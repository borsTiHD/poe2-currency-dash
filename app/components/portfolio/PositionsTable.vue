<script setup lang="ts">
import { FlexRender } from '@tanstack/vue-table'
import { usePortfolioTable } from '~/composables/usePortfolioTable'
import { pageCount } from '~/utils/marketTable'
import type { PortfolioDrop } from '~/utils/portfolio'
import { PORTFOLIO_PAGE_SIZES, type PortfolioTableRow } from '~/utils/portfolioTable'
import { formatChange, formatCompact, formatRateDisplay } from '~/utils/rates'

const props = defineProps<{
  rows: PortfolioTableRow[]
  drops: Map<string, PortfolioDrop>
  targetName: string
  targetImage?: string
  changeHeader: string
  columnLabels: Record<string, string>
  formatShare: (value: number | null) => string
  linkFor: (row: PortfolioTableRow) => { path: string, query: Record<string, string> }
}>()

const emit = defineEmits<{
  amount: [row: PortfolioTableRow, value: string]
  remove: [row: PortfolioTableRow]
}>()

const page = defineModel<number>('page', { required: true })
const pageSize = defineModel<number>('pageSize', { required: true })

const { t, locale } = useI18n()

const container = useTemplateRef<HTMLElement>('container')
const width = useElementWidth(container)
const { table, pageRows, sortedRows, sortIcon, ariaSort, isSorted, droppedColumns, compact, withSparkline } = usePortfolioTable(toRef(props, 'rows'), {
  changeHeader: computed(() => props.changeHeader),
  page,
  pageSize,
  width
})

const RIGHT_ALIGNED = new Set(['amount', 'price', 'change', 'value', 'share', 'actions'])

const total = computed(() => sortedRows.value.length)
const pages = computed(() => pageCount(total.value, pageSize.value))
const firstIndex = computed(() => total.value ? (page.value - 1) * pageSize.value + 1 : 0)
const lastIndex = computed(() => Math.min(total.value, page.value * pageSize.value))
const pageSizeOptions = computed(() => PORTFOLIO_PAGE_SIZES.map(value => ({ label: t('marketTable.perPage', { count: value }), value: value as number })))

watch(pages, (value) => {
  if (page.value > value) page.value = value
})

const cellPadding = computed(() => compact.value
  ? 'px-1 first:pl-3 last:pr-2'
  : 'px-2.5 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5')
const nameWidth = computed(() => {
  if (compact.value) return width.value < 340 ? 'w-20' : 'w-24'
  return width.value >= 1200 ? 'max-w-72' : 'max-w-56'
})

function changeClass(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || Math.abs(value) < 0.05) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}

function onAmount(row: PortfolioTableRow, event: Event) {
  emit('amount', row, (event.target as HTMLInputElement).value)
}
</script>

<template>
  <div>
    <div
      ref="container"
      class="overflow-x-auto"
    >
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
              class="border-b border-default py-2.5 font-condensed text-[11px] font-semibold tracking-[0.1em] text-muted uppercase"
              :class="[cellPadding, RIGHT_ALIGNED.has(header.column.id) ? 'text-right' : 'text-left', compact ? '' : 'whitespace-nowrap']"
              :aria-sort="header.column.id === 'actions' ? undefined : ariaSort(header.column.id)"
            >
              <span
                v-if="header.column.id === 'actions'"
                class="sr-only"
              >
                <FlexRender :header="header" />
              </span>
              <button
                v-else
                type="button"
                class="inline-flex items-center gap-1 uppercase transition-colors hover:text-highlighted"
                :class="isSorted(header.column.id) ? 'text-highlighted' : ''"
                @click="header.column.toggleSorting()"
              >
                <FlexRender :header="header" />
                <UIcon
                  v-if="!compact || isSorted(header.column.id)"
                  :name="sortIcon(header.column.id)"
                  class="size-3.5 shrink-0"
                  :class="isSorted(header.column.id) ? 'text-primary' : 'text-dimmed'"
                />
              </button>
            </th>
          </tr>
        </thead>

        <tbody class="divide-y divide-(--ui-border-muted)">
          <tr v-if="!pageRows.length">
            <td
              :colspan="table.getAllLeafColumns().length"
              class="px-4 py-12 text-center sm:px-5"
            >
              <p class="text-sm font-medium text-highlighted">
                {{ t('portfolio.noMatchTitle') }}
              </p>
              <p class="mt-1 text-xs text-muted">
                {{ t('portfolio.noMatchDescription') }}
              </p>
            </td>
          </tr>

          <tr
            v-for="row in pageRows"
            :key="row.id"
            class="transition-colors hover:bg-muted"
          >
            <td
              v-for="cell in row.getAllCells()"
              :key="cell.id"
              class="py-2 align-middle whitespace-nowrap"
              :class="[cellPadding, RIGHT_ALIGNED.has(cell.column.id) ? 'text-right' : '']"
            >
              <div
                v-if="cell.column.id === 'name'"
                class="flex min-w-0 items-center"
                :class="compact ? 'gap-2' : 'gap-3'"
              >
                <ItemIcon
                  v-if="row.original.image"
                  :src="row.original.image"
                  :alt="row.original.name"
                  class="shrink-0 object-contain"
                  :class="compact ? 'size-6' : 'size-7'"
                  loading="lazy"
                />
                <UIcon
                  v-else
                  name="i-lucide-coins"
                  class="size-5 shrink-0 text-dimmed"
                />
                <div
                  class="min-w-0"
                  :class="nameWidth"
                >
                  <NuxtLink
                    v-if="row.original.status === 'ok'"
                    :to="linkFor(row.original)"
                    :title="row.original.name"
                    class="block max-w-full text-sm font-medium text-highlighted hover:underline hover:decoration-primary"
                    :class="compact ? 'leading-5 break-words whitespace-normal' : 'truncate'"
                  >
                    {{ row.original.name }}
                  </NuxtLink>
                  <span
                    v-else
                    :title="row.original.name"
                    class="block text-sm font-medium text-toned"
                    :class="compact ? 'leading-5 break-words whitespace-normal' : 'truncate'"
                  >{{ row.original.name }}</span>
                  <p
                    v-if="row.original.detail"
                    class="truncate text-[11px] text-dimmed"
                  >
                    {{ row.original.detail }}
                  </p>
                  <p
                    v-if="row.original.status === 'error' || row.original.status === 'missing'"
                    class="text-[11px] whitespace-normal text-muted"
                  >
                    {{ row.original.status === 'error' ? t('watchlist.statusError') : t('watchlist.statusMissing') }}
                  </p>
                  <p
                    v-if="drops.get(row.original.key)"
                    class="flex items-start gap-1 text-[11px] whitespace-normal"
                    :class="drops.get(row.original.key)!.level === 'warning' ? 'font-semibold text-error' : 'text-toned'"
                  >
                    <UIcon
                      :name="drops.get(row.original.key)!.level === 'warning' ? 'i-lucide-triangle-alert' : 'i-lucide-trending-down'"
                      class="mt-0.5 size-3 shrink-0"
                      :class="drops.get(row.original.key)!.level === 'warning' ? '' : 'text-warning'"
                    />
                    {{ t('portfolio.dropRow', { percent: Math.round(drops.get(row.original.key)!.percent) }) }}
                  </p>
                </div>
              </div>

              <span
                v-else-if="cell.column.id === 'category'"
                class="text-toned"
              >{{ row.original.category }}</span>

              <template v-else-if="cell.column.id === 'amount'">
                <UInput
                  :model-value="String(row.original.position.amount)"
                  type="number"
                  min="0"
                  step="any"
                  inputmode="decimal"
                  size="sm"
                  :class="compact ? 'w-16' : 'w-24'"
                  :ui="{ base: compact ? 'px-1.5 text-right' : 'text-right' }"
                  :aria-label="t('portfolio.amountFor', { name: row.original.name })"
                  @change="onAmount(row.original, $event)"
                />
                <span
                  v-if="row.original.tabAmount !== undefined"
                  class="mt-0.5 block text-[11px] text-muted tabular-nums"
                  :class="compact ? 'whitespace-normal' : ''"
                >{{ t('portfolio.tabAmount', { count: row.original.tabAmount.toLocaleString(locale) }) }}</span>
              </template>

              <USkeleton
                v-else-if="row.original.status === 'loading' && cell.column.id !== 'actions'"
                class="ml-auto h-4 w-14"
              />

              <template v-else-if="cell.column.id === 'price'">
                <template v-if="row.original.unitValue !== null">
                  <ConvertedMark
                    :conversion="row.original.conversion"
                    :item-name="row.original.name"
                    :target-name="targetName"
                    class="mr-1"
                  />
                  <span class="text-toned tabular-nums">{{ formatRateDisplay(row.original.unitValue) }}</span>
                  <DashboardCurrencyUnit
                    :name="targetName"
                    :image="targetImage"
                    class="ml-1.5"
                  />
                </template>
                <span
                  v-else
                  class="text-dimmed"
                >–</span>
              </template>

              <div
                v-else-if="cell.column.id === 'change'"
                class="flex items-center justify-end gap-3"
              >
                <DashboardSparkline
                  v-if="withSparkline && row.original.sparkline.length > 1"
                  :values="row.original.sparkline"
                  :positive="(row.original.change ?? 0) >= 0"
                />
                <span
                  class="min-w-14 font-semibold tabular-nums"
                  :class="changeClass(row.original.change)"
                >{{ formatChange(row.original.change) }}</span>
              </div>

              <template v-else-if="cell.column.id === 'value'">
                <template v-if="row.original.value !== null">
                  <ConvertedMark
                    v-if="droppedColumns.includes('price')"
                    :conversion="row.original.conversion"
                    :item-name="row.original.name"
                    :target-name="targetName"
                    class="mr-1"
                  />
                  <span class="font-semibold text-highlighted tabular-nums">{{ formatCompact(row.original.value) }}</span>
                  <DashboardCurrencyUnit
                    :name="targetName"
                    :image="targetImage"
                    class="ml-1.5"
                  />
                </template>
                <span
                  v-else
                  class="text-dimmed"
                >–</span>
              </template>

              <span
                v-else-if="cell.column.id === 'share'"
                class="inline-flex items-center gap-2"
              >
                <span class="h-1.5 w-14 bg-muted">
                  <span
                    class="block h-full bg-primary"
                    :style="{ width: `${Math.min(100, (row.original.share ?? 0) * 100)}%` }"
                  />
                </span>
                <span class="w-12 text-xs text-muted tabular-nums">{{ formatShare(row.original.share) }}</span>
              </span>

              <UButton
                v-else-if="cell.column.id === 'actions'"
                color="neutral"
                variant="ghost"
                size="xs"
                icon="i-lucide-x"
                :aria-label="t('portfolio.remove', { name: row.original.name })"
                @click="emit('remove', row.original)"
              />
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

    <footer
      v-if="total > PORTFOLIO_PAGE_SIZES[0]"
      class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-default px-4 py-3 sm:px-5"
    >
      <span class="text-xs text-muted tabular-nums">{{ t('marketTable.range', { from: firstIndex, to: lastIndex, total }) }}</span>
      <USelect
        v-model="pageSize"
        :items="pageSizeOptions"
        size="xs"
        class="w-36"
        :aria-label="t('marketTable.pageSize')"
      />
      <UPagination
        v-if="pages > 1"
        v-model:page="page"
        :total="total"
        :items-per-page="pageSize"
        :sibling-count="width > 0 && width < 400 ? 0 : 1"
        size="xs"
        show-edges
        class="sm:ml-auto"
      />
    </footer>
  </div>
</template>
