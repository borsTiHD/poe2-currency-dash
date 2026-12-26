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
import type { PortfolioTableRow } from '~/utils/portfolioTable'
import { fitColumns, PORTFOLIO_TABLE_FIT, SPARKLINE_COLUMN_WIDTH, type PortfolioColumnId } from '~/utils/tableColumns'
import { visibleSorting } from '~/utils/layoutSections'
import { useLayoutPreferences } from '~/composables/useLayoutPreferences'

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic }
})

const COLUMN_IDS: PortfolioColumnId[] = ['name', 'category', 'amount', 'price', 'change', 'value', 'share', 'actions']
const OPTIONAL_COLUMNS: PortfolioColumnId[] = ['category', 'price', 'change', 'share']
const DEFAULT_SORTING: SortingState = [{ id: 'value', desc: true }]

export function usePortfolioTable(
  rows: Ref<PortfolioTableRow[]>,
  options: {
    changeHeader: Ref<string>
    page: Ref<number>
    pageSize: Ref<number>
    /** Available table width in px, 0 while unknown. */
    width: Ref<number>
  }
) {
  const { t } = useI18n()
  const { isColumnHidden } = useLayoutPreferences()
  const chosenColumns = computed(() => COLUMN_IDS.filter(id => !OPTIONAL_COLUMNS.includes(id) || !isColumnHidden('portfolio', id)))
  const hasSparkline = computed(() => rows.value.some(row => row.sparkline.length > 1))
  const withSparkline = computed(() => hasSparkline.value && chosenColumns.value.includes('change')
    && !fitColumns(chosenColumns.value, options.width.value, PORTFOLIO_TABLE_FIT, SPARKLINE_COLUMN_WIDTH).dropped.length)
  const fitted = computed(() => fitColumns(chosenColumns.value, options.width.value, PORTFOLIO_TABLE_FIT))
  const droppedColumns = computed(() => fitted.value.dropped)
  const compact = computed(() => fitted.value.compact)
  const isVisible = (id: string) => chosenColumns.value.some(column => column === id && !droppedColumns.value.includes(column))

  const sorting = ref<SortingState>([])
  const activeSorting = computed<SortingState>(() => visibleSorting(
    sorting.value.length ? sorting.value : DEFAULT_SORTING,
    DEFAULT_SORTING,
    isVisible,
    { id: 'name', desc: false }
  ))

  const columnHelper = createColumnHelper<typeof features, PortfolioTableRow>()
  const allColumns = columnHelper.columns([
    columnHelper.accessor('name', { header: () => t('marketTable.columns.name'), enableSorting: true, sortFn: 'alphanumeric' }),
    columnHelper.accessor('category', { header: () => t('marketTable.columns.category'), enableSorting: true, sortFn: 'alphanumeric' }),
    columnHelper.accessor(row => row.position.amount, { id: 'amount', header: () => t('portfolio.amount'), enableSorting: true, sortFn: 'basic' }),
    columnHelper.accessor(row => row.unitValue ?? undefined, { id: 'price', header: () => t('table.columns.price'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('change', { header: () => options.changeHeader.value, enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor(row => row.value ?? undefined, { id: 'value', header: () => t('portfolio.columns.value'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor(row => row.share ?? undefined, { id: 'share', header: () => t('portfolio.columns.share'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.display({ id: 'actions', header: () => t('portfolio.columns.actions'), enableSorting: false })
  ])
  const columns = computed(() => allColumns.filter((_, index) => isVisible(COLUMN_IDS[index]!)))

  const table = useTable({
    features,
    data: rows,
    columns,
    state: computed(() => ({ sorting: activeSorting.value })),
    onSortingChange: (updater) => {
      sorting.value = typeof updater === 'function' ? updater(activeSorting.value) : updater
      options.page.value = 1
    },
    getRowId: (row: PortfolioTableRow) => row.key
  })

  const sortedRows = computed(() => table.getRowModel().rows)
  const pageRows = computed(() => {
    const start = (options.page.value - 1) * options.pageSize.value
    return sortedRows.value.slice(start, start + options.pageSize.value)
  })

  const sortedBy = (id: string) => activeSorting.value.find(entry => entry.id === id)
  const isSorted = (id: string) => Boolean(sortedBy(id))

  function sortIcon(id: string): string {
    const sorted = sortedBy(id)
    if (!sorted) return 'i-lucide-chevrons-up-down'
    return sorted.desc ? 'i-lucide-arrow-down' : 'i-lucide-arrow-up'
  }

  function ariaSort(id: string): 'ascending' | 'descending' | 'none' {
    const sorted = sortedBy(id)
    if (!sorted) return 'none'
    return sorted.desc ? 'descending' : 'ascending'
  }

  return { table, pageRows, sortedRows, sortIcon, ariaSort, isSorted, droppedColumns, compact, withSparkline }
}
