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
import { visibleSorting } from '~/utils/layoutSections'
import { useLayoutPreferences } from '~/composables/useLayoutPreferences'

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic }
})

export type MarketColumnId = 'name' | 'category' | 'price' | 'change' | 'volume' | 'gggVolume' | 'listings'

export function useMarketTable(
  rows: Ref<MarketRow[]>,
  options: {
    categoryLabel: (row: MarketRow) => string
    changeHeader: Ref<string>
    volumeHeader: Ref<string>
    gggVolumeHeader: Ref<string>
    page: Ref<number>
    pageSize: Ref<number>
  }
) {
  const { t } = useI18n()
  const showVolume = computed(() => rows.value.some(row => row.volume !== undefined))
  const showGggVolume = computed(() => rows.value.some(row => row.gggVolume !== undefined))
  const showListings = computed(() => rows.value.some(row => row.listings !== undefined))
  const showCategory = computed(() => new Set(rows.value.map(row => options.categoryLabel(row))).size > 1)

  const { isColumnHidden } = useLayoutPreferences()
  const available = (id: MarketColumnId) => {
    if (id === 'category') return showCategory.value
    if (id === 'volume') return showVolume.value
    if (id === 'gggVolume') return showGggVolume.value
    if (id === 'listings') return showListings.value
    return true
  }
  const isVisible = (id: string) => id === 'name' || (available(id as MarketColumnId) && !isColumnHidden('market', id))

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
    columnHelper.accessor('volume', { header: () => options.volumeHeader.value, enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('gggVolume', { header: () => options.gggVolumeHeader.value, enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('listings', { header: () => t('table.columns.listings'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' })
  ])
  const columnIds: MarketColumnId[] = ['name', 'category', 'price', 'change', 'volume', 'gggVolume', 'listings']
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

  return { table, pageRows, sortedRows, sortIcon, ariaSort, isSorted, showCategory, showVolume, showGggVolume, showListings, availableColumns }
}
