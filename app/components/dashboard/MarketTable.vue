<script setup lang="ts">
import { FlexRender } from '@tanstack/vue-table'
import { formatChange, formatCompact, formatRate, formatRateDisplay } from '~/utils/rates'
import { MARKET_PAGE_SIZES, pageCount, type MarketRow } from '~/utils/marketTable'
import { useMarketTable } from '~/composables/useMarketTable'

const props = defineProps<{
  rows: MarketRow[]
  allMode: boolean
  targetName: string
  invert: boolean
  changeHeader: string
  loading?: boolean
  linkFor: (row: MarketRow) => { path: string, query: Record<string, string> }
}>()

const page = defineModel<number>('page', { required: true })
const pageSize = defineModel<number>('pageSize', { required: true })

const { t } = useI18n()

function categoryLabel(row: MarketRow): string {
  if (props.allMode) return t(`categories.${row.type}`)
  return row.group || t('marketMap.groupOther')
}

const rowsRef = toRef(props, 'rows')
const changeHeader = computed(() => props.changeHeader)
const volumeHeader = computed(() => t('marketTable.columns.volume', { target: props.targetName }))
const gggVolumeHeader = computed(() => t('marketTable.columns.gggVolume', { target: props.targetName }))
const { table, pageRows, sortedRows, sortIcon, ariaSort, isSorted, showVolume, showGggVolume, availableColumns } = useMarketTable(rowsRef, {
  categoryLabel,
  changeHeader,
  volumeHeader,
  gggVolumeHeader,
  page,
  pageSize
})

const RIGHT_ALIGNED = new Set(['price', 'change', 'volume', 'gggVolume', 'listings'])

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

function unitFor(row: MarketRow): string {
  return props.invert ? row.name : props.targetName
}
</script>

<template>
  <div>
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
                v-if="!header.isPlaceholder"
                type="button"
                class="inline-flex items-center gap-1 uppercase transition-colors hover:text-highlighted"
                :class="isSorted(header.column.id) ? 'text-highlighted' : ''"
                @click="header.column.toggleSorting()"
              >
                <FlexRender :header="header" />
                <UIcon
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
              class="px-4 py-2 align-middle whitespace-nowrap sm:px-5"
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
                  <div class="min-w-0 max-w-72">
                    <NuxtLink
                      :to="linkFor(row.original)"
                      class="block max-w-full truncate text-left text-sm font-medium text-highlighted after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-primary focus-visible:outline-none focus-visible:after:outline-1 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary"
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
                  <span class="ml-1.5 inline-block max-w-40 truncate align-bottom text-xs text-dimmed">{{ unitFor(row.original) }}</span>
                  <GoldFee
                    :trades="[invert
                      ? { give: { name: row.original.name, amount: row.original.rate }, get: { name: targetName, amount: 1 } }
                      : { give: { name: targetName, amount: row.original.rate }, get: { name: row.original.name, amount: 1 } }]"
                    class="ml-1.5 align-middle"
                  />
                  <span
                    v-if="formatRateDisplay(row.original.rate) === '<0.1'"
                    class="block text-[11px] text-muted"
                  >{{ invert
                    ? t('stats.inverseHint', { from: row.original.name, value: formatRate(1 / row.original.rate), to: targetName })
                    : t('stats.inverseHint', { from: targetName, value: formatRate(1 / row.original.rate), to: row.original.name }) }}</span>
                </template>
                <span
                  v-else
                  class="text-dimmed"
                >–</span>
              </template>

              <template v-else-if="cell.column.id === 'change'">
                <div class="flex items-center justify-end gap-3">
                  <DashboardSparkline
                    v-if="row.original.sparkline.length"
                    :values="row.original.sparkline"
                    :positive="(row.original.change ?? 0) >= 0"
                  />
                  <span
                    class="w-16 font-semibold tabular-nums"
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

              <template v-else-if="cell.column.id === 'listings'">
                <span class="text-toned tabular-nums">{{ row.original.listings === undefined ? '–' : formatCompact(row.original.listings) }}</span>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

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
