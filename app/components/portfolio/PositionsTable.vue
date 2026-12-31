<script setup lang="ts">
import { usePortfolioTable } from '~/composables/usePortfolioTable'
import type { PortfolioDrop } from '~/utils/portfolio'
import { PORTFOLIO_PAGE_SIZES, type PortfolioTableRow } from '~/utils/portfolioTable'
import { changeClass, formatChange, formatCompact, formatRateDisplay } from '~/utils/rates'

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
const { table, sorting, total, pageRows, droppedColumns, compact, withSparkline } = usePortfolioTable(toRef(props, 'rows'), {
  changeHeader: toRef(props, 'changeHeader'),
  page,
  pageSize,
  width
})

const RIGHT_ALIGNED = new Set(['amount', 'price', 'change', 'value', 'share', 'actions'])

const cellPadding = computed(() => compact.value
  ? 'px-1 first:pl-3 last:pr-2'
  : 'px-2.5 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5')
const nameWidth = computed(() => {
  if (compact.value) return width.value < 340 ? 'w-20' : 'w-24'
  return width.value >= 1200 ? 'max-w-72' : 'max-w-56'
})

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
        <TableHead
          :header-groups="table.getHeaderGroups()"
          :sorting="sorting"
          :right-aligned="RIGHT_ALIGNED"
          :padding="cellPadding"
          :compact="compact"
        />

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
              <TableNameCell
                v-if="cell.column.id === 'name'"
                :name="row.original.name"
                :image="row.original.image"
                :to="row.original.status === 'ok' ? linkFor(row.original) : undefined"
                :name-width="nameWidth"
                :icon-size="compact ? 'size-6' : 'size-7'"
                :compact="compact"
              >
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
              </TableNameCell>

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

    <TableFooter
      v-if="total > PORTFOLIO_PAGE_SIZES[0]"
      v-model:page="page"
      v-model:page-size="pageSize"
      :total="total"
      :page-sizes="PORTFOLIO_PAGE_SIZES"
      :width="width"
    />
  </div>
</template>
