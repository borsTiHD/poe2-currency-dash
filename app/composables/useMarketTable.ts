import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
  type SortingState
} from '@tanstack/vue-table'
import type { MarketRow } from '~/utils/marketTable'
import { fitColumns, MARKET_TABLE_FIT, SPARKLINE_COLUMN_WIDTH, type MarketColumnId } from '~/utils/tableColumns'
import { visibleSorting } from '~/utils/layoutSections'
import { useLayoutPreferences } from '~/composables/useLayoutPreferences'

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic }
})

export function useMarketTable(
  rows: Ref<MarketRow[]>,
  options: {
    categoryLabel: (row: MarketRow) => string
    changeHeader: Ref<string>
    page: Ref<number>
    pageSize: Ref<number>
    /** Available table width in px, 0 while unknown. */
    width: Ref<number>
  }
) {
  const { t } = useI18n()
  const showVolume = computed(() => rows.value.some(row => row.volume !== undefined))
  const showGggVolume = computed(() => rows.value.some(row => row.gggVolume !== undefined))
  const showGggStock = computed(() => rows.value.some(row => row.gggStockValue !== undefined))
  const showGggSwing = computed(() => rows.value.some(row => row.gggSwing !== undefined))
  const showListings = computed(() => rows.value.some(row => row.listings !== undefined))
  const showCategory = computed(() => new Set(rows.value.map(row => options.categoryLabel(row))).size > 1)

  const { isColumnHidden } = useLayoutPreferences()
  const available = (id: MarketColumnId) => {
    if (id === 'category') return showCategory.value
    if (id === 'volume') return showVolume.value
    if (id === 'gggVolume') return showGggVolume.value
    if (id === 'gggStock') return showGggStock.value
    if (id === 'gggSwing') return showGggSwing.value
    if (id === 'listings') return showListings.value
    return true
  }
  const columnIds: MarketColumnId[] = ['name', 'category', 'price', 'change', 'volume', 'gggVolume', 'gggStock', 'gggSwing', 'listings']
  const chosenColumns = computed(() => columnIds.filter(id => id === 'name' || (available(id) && !isColumnHidden('market', id))))
  const hasSparkline = computed(() => rows.value.some(row => row.sparkline.length > 0))
  const fitted = computed(() => fitColumns(
    chosenColumns.value,
    options.width.value,
    MARKET_TABLE_FIT,
    hasSparkline.value && chosenColumns.value.includes('change') ? SPARKLINE_COLUMN_WIDTH : 0
  ))
  const droppedColumns = computed(() => fitted.value.dropped)
  const compact = computed(() => fitted.value.compact)
  const visibleColumns = computed(() => new Set<string>(chosenColumns.value.filter(id => !droppedColumns.value.includes(id))))
  const isVisible = (id: string) => visibleColumns.value.has(id)

  const sorting = ref<SortingState>([])
  const defaultSorting = computed<SortingState>(() => {
    if (showVolume.value) return [{ id: 'volume', desc: true }]
    if (showListings.value) return [{ id: 'listings', desc: true }]
    return [{ id: 'price', desc: true }]
  })
  const activeSorting = computed<SortingState>(() => visibleSorting(
    sorting.value.length ? sorting.value : defaultSorting.value,
    [...defaultSorting.value, { id: 'price', desc: true }],
    isVisible,
    { id: 'name', desc: false }
  ))

  const columnHelper = createColumnHelper<typeof features, MarketRow>()
  const allColumns = columnHelper.columns([
    columnHelper.accessor('name', { header: () => t('marketTable.columns.name'), enableSorting: true, sortFn: 'alphanumeric' }),
    columnHelper.accessor(row => `${options.categoryLabel(row)} ${row.group}`, { id: 'category', header: () => t('marketTable.columns.category'), enableSorting: true, sortFn: 'alphanumeric' }),
    columnHelper.accessor(row => row.rate ?? undefined, { id: 'price', header: () => t('table.columns.price'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('change', { header: () => options.changeHeader.value, enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('volume', { header: () => t('marketTable.columns.volume'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('gggVolume', { header: () => t('marketTable.columns.gggVolume'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('gggStockValue', { id: 'gggStock', header: () => t('marketTable.columns.gggStock'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('gggSwing', { header: () => t('marketTable.columns.gggSwing'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('listings', { header: () => t('table.columns.listings'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' })
  ])
  const columns = computed(() => allColumns.filter((_, index) => isVisible(columnIds[index]!)))
  const availableColumns = computed(() => columnIds.filter(id => id !== 'name' && available(id)))

  const table = useTable({
    features,
    data: rows,
    columns,
    state: computed(() => ({ sorting: activeSorting.value })),
    onSortingChange: (updater) => {
      sorting.value = typeof updater === 'function' ? updater(activeSorting.value) : updater
      options.page.value = 1
    },
    getRowId: (row: MarketRow) => row.key
  })

  const sortedRows = computed(() => table.getRowModel().rows)
  const pageRows = computed(() => {
    const start = (options.page.value - 1) * options.pageSize.value
    return sortedRows.value.slice(start, start + options.pageSize.value)
  })

  function sortIcon(id: string): string {
    const sorted = activeSorting.value.find(s => s.id === id)
    if (!sorted) return 'i-lucide-chevrons-up-down'
    return sorted.desc ? 'i-lucide-arrow-down' : 'i-lucide-arrow-up'
  }

  function ariaSort(id: string): 'ascending' | 'descending' | 'none' {
    const sorted = activeSorting.value.find(s => s.id === id)
    if (!sorted) return 'none'
    return sorted.desc ? 'descending' : 'ascending'
  }

  function isSorted(id: string): boolean {
    return activeSorting.value.some(s => s.id === id)
  }

  return { table, pageRows, sortedRows, sortIcon, ariaSort, isSorted, showCategory, showVolume, showGggVolume, showGggStock, showGggSwing, showListings, availableColumns, droppedColumns, compact }
}
