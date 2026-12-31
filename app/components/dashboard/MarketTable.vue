<script setup lang="ts">
import { changeClass, formatChange, formatCompact, formatRate, formatRateDisplay, formatSwing } from '~/utils/rates'
import { MARKET_PAGE_SIZES, type MarketRow } from '~/utils/marketTable'
import { useMarketTable } from '~/composables/useMarketTable'

const props = defineProps<{
  rows: MarketRow[]
  allMode: boolean
  targetName: string
  targetImage?: string
  invert: boolean
  changeHeader: string
  loading?: boolean
  linkFor: (row: MarketRow) => { path: string, query: Record<string, string> }
  columnLabels: Record<string, string>
}>()

const page = defineModel<number>('page', { required: true })
const pageSize = defineModel<number>('pageSize', { required: true })

const { t } = useI18n()

function categoryLabel(row: MarketRow): string {
  if (props.allMode) return t(`categories.${row.type}`)
  return row.group || t('marketMap.groupOther')
}

const container = useTemplateRef<HTMLElement>('container')
const width = useElementWidth(container)
const { table, sorting, total, pageRows, availableColumns, droppedColumns, compact } = useMarketTable(toRef(props, 'rows'), {
  categoryLabel,
  changeHeader: toRef(props, 'changeHeader'),
  page,
  pageSize,
  width
})

const RIGHT_ALIGNED = new Set(['price', 'change', 'volume', 'gggVolume', 'gggStock', 'gggSwing', 'listings'])

defineExpose({ availableColumns })
const hints = computed(() => Object.fromEntries((['volume', 'gggVolume', 'gggStock', 'gggSwing'] as const)
  .map(id => [id, t(`marketTable.${id}Hint`, { target: props.targetName })])))

interface PriceUnit {
  name: string
  image?: string
}

function unitsFor(row: MarketRow): { unit: PriceUnit, per: PriceUnit } {
  const item = { name: row.name, image: row.image }
  const target = { name: props.targetName, image: props.targetImage }
  return props.invert ? { unit: item, per: target } : { unit: target, per: item }
}

function inverseRate(row: MarketRow): string | null {
  return row.rate !== null && formatRateDisplay(row.rate) === '<0.1' ? formatRate(1 / row.rate) : null
}

const nameWidth = computed(() => {
  if (compact.value) return width.value < 340 ? 'w-20' : 'w-24'
  return width.value >= 1440 ? 'max-w-72' : 'max-w-60'
})
const cellPadding = computed(() => compact.value
  ? 'px-1.5 first:pl-3 last:pr-3'
  : 'px-2.5 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5')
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
          :hints="hints"
        />

        <tbody class="divide-y divide-(--ui-border-muted)">
          <TablePlaceholder
            v-if="!pageRows.length"
            :colspan="table.getAllLeafColumns().length || 4"
            :loading="loading && !rows.length"
            :loading-text="t('marketTable.loading')"
            :empty-title="t('marketTable.emptyTitle')"
            :empty-description="t('marketTable.emptyDescription')"
          />

          <tr
            v-for="row in pageRows"
            :key="row.id"
            class="relative cursor-pointer transition-colors hover:bg-muted"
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
                :to="linkFor(row.original)"
                row-link
                :item="row.original"
                :trade-url="row.original.tradeUrl"
                :name-width="nameWidth"
                :compact="compact"
              >
                <p
                  v-if="row.original.hint"
                  class="truncate text-[11px] text-dimmed"
                >
                  {{ row.original.hint }}
                </p>
              </TableNameCell>

              <template v-else-if="cell.column.id === 'category'">
                <span class="text-sm text-toned">{{ categoryLabel(row.original) }}</span>
                <span
                  v-if="allMode && row.original.group && row.original.group !== categoryLabel(row.original)"
                  class="block max-w-48 truncate text-[11px] text-dimmed"
                >{{ row.original.group }}</span>
              </template>

              <template v-else-if="cell.column.id === 'price'">
                <template v-if="row.original.rate !== null">
                  <ConvertedMark
                    :conversion="row.original.conversion"
                    :item-name="row.original.name"
                    :target-name="targetName"
                    :invert="invert"
                    class="mr-1"
                  />
                  <span class="font-semibold text-highlighted tabular-nums">{{ formatRateDisplay(row.original.rate) }}</span>
                  <DashboardCurrencyUnit
                    v-bind="unitsFor(row.original).unit"
                    class="ml-1.5"
                  />
                  <GoldFee
                    v-if="!compact"
                    :trades="[invert
                      ? { give: { name: row.original.name, amount: row.original.rate }, get: { name: targetName, amount: 1 } }
                      : { give: { name: targetName, amount: row.original.rate }, get: { name: row.original.name, amount: 1 } }]"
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
                <span
                  v-else
                  class="text-dimmed"
                >–</span>
              </template>

              <template v-else-if="cell.column.id === 'change'">
                <div
                  class="flex items-center justify-end"
                  :class="compact ? '' : 'gap-3'"
                >
                  <DashboardSparkline
                    v-if="row.original.sparkline.length && !compact"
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
                <span class="text-toned tabular-nums">{{ row.original.volume === undefined ? '–' : formatCompact(row.original.volume) }}</span>
              </template>

              <template v-else-if="cell.column.id === 'gggVolume'">
                <span class="text-toned tabular-nums">{{ row.original.gggVolume === undefined ? '–' : formatCompact(row.original.gggVolume) }}</span>
              </template>

              <template v-else-if="cell.column.id === 'gggStock'">
                <span class="text-toned tabular-nums">{{ row.original.gggStockValue === undefined ? '–' : formatCompact(row.original.gggStockValue) }}</span>
                <span
                  v-if="row.original.gggStock !== undefined"
                  class="block text-[11px] text-dimmed tabular-nums"
                >{{ t('marketTable.gggStockUnits', { count: formatCompact(row.original.gggStock) }) }}</span>
              </template>

              <template v-else-if="cell.column.id === 'gggSwing'">
                <span class="text-toned tabular-nums">{{ row.original.gggSwing === undefined ? '–' : formatSwing(row.original.gggSwing) }}</span>
              </template>

              <template v-else-if="cell.column.id === 'listings'">
                <span class="text-toned tabular-nums">{{ row.original.listings === undefined ? '–' : formatCompact(row.original.listings) }}</span>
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

    <TableFooter
      v-if="total"
      v-model:page="page"
      v-model:page-size="pageSize"
      :total="total"
      :page-sizes="MARKET_PAGE_SIZES"
      :width="width"
    />
  </div>
</template>
