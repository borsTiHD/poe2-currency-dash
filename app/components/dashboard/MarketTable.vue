<script setup lang="ts">
import { FlexRender } from '@tanstack/vue-table'
import { formatChange, formatCompact, formatRate, formatRateDisplay, formatSwing } from '~/utils/rates'
import { MARKET_PAGE_SIZES, pageCount, type MarketRow } from '~/utils/marketTable'
import { MARKET_COMPACT_WIDTH } from '~/utils/marketColumns'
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
const width = ref(0)
const compact = computed(() => width.value > 0 && width.value < MARKET_COMPACT_WIDTH)
let observer: ResizeObserver | null = null

onMounted(() => {
  if (!container.value) return
  width.value = container.value.clientWidth
  observer = new ResizeObserver(() => {
    width.value = container.value?.clientWidth ?? 0
  })
  observer.observe(container.value)
})
onBeforeUnmount(() => observer?.disconnect())

const rowsRef = toRef(props, 'rows')
const changeHeader = computed(() => props.changeHeader)
const { table, pageRows, sortedRows, sortIcon, ariaSort, isSorted, showVolume, showGggVolume, showGggStock, showGggSwing, availableColumns, droppedColumns } = useMarketTable(rowsRef, {
  categoryLabel,
  changeHeader,
  page,
  pageSize,
  width
})

const droppedNames = computed(() => droppedColumns.value.map(id => props.columnLabels[id] ?? id).join(', '))

const RIGHT_ALIGNED = new Set(['price', 'change', 'volume', 'gggVolume', 'gggStock', 'gggSwing', 'listings'])

defineExpose({ availableColumns })
const total = computed(() => sortedRows.value.length)
const pages = computed(() => pageCount(total.value, pageSize.value))
const firstIndex = computed(() => total.value ? (page.value - 1) * pageSize.value + 1 : 0)
const lastIndex = computed(() => Math.min(total.value, page.value * pageSize.value))
const pageSizeOptions = computed(() => MARKET_PAGE_SIZES.map(value => ({ label: t('marketTable.perPage', { count: value }), value: value as number })))

watch(pages, (value) => {
  if (page.value > value) page.value = value
})

function changeClass(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || Math.abs(value) < 0.05) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}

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
              :aria-sort="ariaSort(header.column.id)"
            >
              <button
                v-if="!header.isPlaceholder"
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
              <UTooltip
                v-if="header.column.id === 'gggVolume' && showGggVolume"
                :text="t('marketTable.gggVolumeHint', { target: targetName })"
                :delay-duration="250"
              >
                <UIcon
                  name="i-lucide-info"
                  class="ml-1 inline-block size-3.5 align-text-bottom text-dimmed"
                />
              </UTooltip>
              <UTooltip
                v-if="header.column.id === 'gggStock' && showGggStock"
                :text="t('marketTable.gggStockHint', { target: targetName })"
                :delay-duration="250"
              >
                <UIcon
                  name="i-lucide-info"
                  class="ml-1 inline-block size-3.5 align-text-bottom text-dimmed"
                />
              </UTooltip>
              <UTooltip
                v-if="header.column.id === 'gggSwing' && showGggSwing"
                :text="t('marketTable.gggSwingHint', { target: targetName })"
                :delay-duration="250"
              >
                <UIcon
                  name="i-lucide-info"
                  class="ml-1 inline-block size-3.5 align-text-bottom text-dimmed"
                />
              </UTooltip>
              <UTooltip
                v-if="header.column.id === 'volume' && showVolume"
                :text="t('marketTable.volumeHint', { target: targetName })"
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
          <tr v-if="loading && !rows.length">
            <td
              :colspan="table.getAllLeafColumns().length || 4"
              class="px-4 py-14 text-center text-sm text-muted sm:px-5"
            >
              <span class="inline-flex items-center gap-2">
                <UIcon
                  name="i-lucide-loader-circle"
                  class="size-4 animate-spin text-primary"
                />
                {{ t('marketTable.loading') }}
              </span>
            </td>
          </tr>

          <tr v-else-if="!pageRows.length">
            <td
              :colspan="table.getAllLeafColumns().length || 4"
              class="px-4 py-14 text-center sm:px-5"
            >
              <div class="mx-auto max-w-sm space-y-1">
                <p class="text-sm font-medium text-highlighted">
                  {{ t('marketTable.emptyTitle') }}
                </p>
                <p class="text-xs text-muted">
                  {{ t('marketTable.emptyDescription') }}
                </p>
              </div>
            </td>
          </tr>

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
              <template v-if="cell.column.id === 'name'">
                <div
                  class="flex min-w-0 items-center"
                  :class="compact ? 'gap-2' : 'gap-3'"
                >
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
                  <div
                    class="min-w-0"
                    :class="nameWidth"
                  >
                    <NuxtLink
                      :to="linkFor(row.original)"
                      :title="row.original.name"
                      class="block max-w-full text-left text-sm font-medium text-highlighted after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-primary focus-visible:outline-none focus-visible:after:outline-1 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary"
                      :class="compact ? 'leading-5 break-words whitespace-normal' : 'truncate'"
                    >
                      {{ row.original.name }}
                    </NuxtLink>
                    <p
                      v-if="row.original.hint"
                      class="truncate text-[11px] text-dimmed"
                    >
                      {{ row.original.hint }}
                    </p>
                  </div>
                  <DashboardWatchlistToggle
                    v-if="!compact"
                    :id="row.original.id"
                    :type="row.original.type"
                    :name="row.original.name"
                    :image="row.original.image"
                  />
                  <UTooltip
                    v-if="row.original.tradeUrl && !compact"
                    :text="t('table.openTrade')"
                  >
                    <a
                      :href="row.original.tradeUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="relative z-10 inline-flex shrink-0 text-dimmed hover:text-primary"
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

              <template v-else-if="cell.column.id === 'category'">
                <span class="text-sm text-toned">{{ categoryLabel(row.original) }}</span>
                <span
                  v-if="allMode && row.original.group && row.original.group !== categoryLabel(row.original)"
                  class="block max-w-48 truncate text-[11px] text-dimmed"
                >{{ row.original.group }}</span>
              </template>

              <template v-else-if="cell.column.id === 'price'">
                <template v-if="row.original.rate !== null">
                  <span class="font-semibold text-highlighted tabular-nums">{{ formatRateDisplay(row.original.rate) }}</span>
                  <DashboardMarketUnit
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
                    1 <DashboardMarketUnit v-bind="unitsFor(row.original).unit" />
                    = {{ inverseRate(row.original) }}
                    <DashboardMarketUnit v-bind="unitsFor(row.original).per" />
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

    <p
      v-if="droppedNames"
      class="flex items-center gap-1.5 border-t border-default px-4 py-2 text-xs text-muted sm:px-5"
    >
      <UIcon
        name="i-lucide-columns-3"
        class="size-3.5 shrink-0"
      />
      {{ t('marketTable.columnsDropped', { columns: droppedNames }) }}
    </p>

    <footer
      v-if="total"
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
        :sibling-count="1"
        size="xs"
        show-edges
        class="sm:ml-auto"
      />
    </footer>
  </div>
</template>
