import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
  type SortingState
} from '@tanstack/vue-table'
import type { MaybeRefOrGetter } from 'vue'
import { visibleSorting } from '~/utils/layoutSections'
import { pageCount } from '~/utils/marketTable'
import { fitColumns, type TableFit } from '~/utils/tableColumns'

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic }
})

export function fittedColumnHelper<Row extends RowData>() {
  return createColumnHelper<typeof features, Row>()
}

/**
 * Sortable table that leaves out side columns instead of scrolling horizontally (`fitColumns`).
 * Sorting never sticks to a column that is hidden or left out; `name` always stays.
 */
export function useFittedTable<Row extends RowData, Id extends string>(options: {
  rows: Ref<Row[]>
  rowId: (row: Row) => string
  /** Definitions of all columns, in the order of `columnIds`. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ReadonlyArray<ColumnDef<typeof features, Row, any>>
  columnIds: readonly Id[]
  /** Columns that have data and are not hidden by the visitor. */
  chosen: Ref<Id[]>
  /** Available table width in px, 0 while unknown. */
  width: Ref<number>
  fit: TableFit<Id>
  /** Width of extras inside the columns, e.g. a sparkline. */
  extraWidth?: MaybeRefOrGetter<number>
  defaultSorting: MaybeRefOrGetter<SortingState>
  /** Used when the sorted column is not visible; default: `defaultSorting`. */
  fallbackSorting?: MaybeRefOrGetter<SortingState>
  paging?: { page: Ref<number>, pageSize: Ref<number> }
}) {
  const fitted = computed(() => fitColumns(options.chosen.value, options.width.value, options.fit, toValue(options.extraWidth) ?? 0))
  const droppedColumns = computed(() => fitted.value.dropped)
  const compact = computed(() => fitted.value.compact)
  const visible = computed(() => new Set<string>(options.chosen.value.filter(id => !droppedColumns.value.includes(id))))

  const chosenSorting = ref<SortingState>([])
  const sorting = computed<SortingState>(() => visibleSorting(
    chosenSorting.value.length ? chosenSorting.value : toValue(options.defaultSorting),
    toValue(options.fallbackSorting ?? options.defaultSorting),
    id => visible.value.has(id),
    { id: 'name', desc: false }
  ))

  const table = useTable({
    features,
    data: options.rows,
    columns: computed(() => options.columns.filter((_, index) => visible.value.has(options.columnIds[index]!))),
    state: computed(() => ({ sorting: sorting.value })),
    onSortingChange: (updater) => {
      chosenSorting.value = typeof updater === 'function' ? updater(sorting.value) : updater
      if (options.paging) options.paging.page.value = 1
    },
    getRowId: options.rowId
  })

  const total = computed(() => table.getRowModel().rows.length)
  const pageRows = computed(() => {
    const rows = table.getRowModel().rows
    if (!options.paging) return rows
    const { page, pageSize } = options.paging
    return rows.slice((page.value - 1) * pageSize.value, page.value * pageSize.value)
  })

  if (options.paging) {
    const { page, pageSize } = options.paging
    watch(() => pageCount(total.value, pageSize.value), (pages) => {
      if (page.value > pages) page.value = pages
    })
  }

  return { table, sorting, total, pageRows, droppedColumns, compact }
}
