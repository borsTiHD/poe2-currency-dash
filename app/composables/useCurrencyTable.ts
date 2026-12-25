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
import type { CurrencySeries, ExchangeType } from '~~/shared/types/poe'
import type { PriceConversion } from '~~/shared/utils/priceOrigin'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { seriesForRange } from '~/utils/rates'
import { visibleSorting } from '~/utils/layoutSections'
import { CURRENCY_TABLE_FIT, fitColumns, SPARKLINE_COLUMN_WIDTH, type CurrencyColumnId } from '~/utils/tableColumns'
import { useLayoutPreferences } from '~/composables/useLayoutPreferences'

export interface CurrencyTableRow {
  id: string
  type: ExchangeType
  name: string
  image?: string
  baseType?: string
  tradeUrl?: string
  price: number
  conversion?: PriceConversion
  volume?: number
  change?: number
  sparkline: Array<number | null>
}

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic }
})

export function useCurrencyTable(
  series: Ref<CurrencySeries[]>,
  range: Ref<RangeMode>,
  /** Available table width in px, 0 while unknown. */
  width: Ref<number>
) {
  const { t } = useI18n()
  const q = ref('')
  const { isColumnHidden } = useLayoutPreferences()
  const columnIds: CurrencyColumnId[] = ['name', 'price', 'comparison', 'change', 'volume']
  const chosenColumns = computed(() => columnIds.filter(id => id === 'name' || !isColumnHidden('currency', id)))
  const fitted = computed(() => fitColumns(
    chosenColumns.value,
    width.value,
    CURRENCY_TABLE_FIT,
    chosenColumns.value.includes('change') ? SPARKLINE_COLUMN_WIDTH : 0
  ))
  const droppedColumns = computed(() => fitted.value.dropped)
  const compact = computed(() => fitted.value.compact)
  const visibleColumns = computed(() => new Set<string>(chosenColumns.value.filter(id => !droppedColumns.value.includes(id))))
  const isVisible = (id: string) => visibleColumns.value.has(id)
  const sorting = ref<SortingState>([{ id: 'price', desc: true }])
  const activeSorting = computed<SortingState>(() => visibleSorting(
    sorting.value,
    [{ id: 'price', desc: true }, { id: 'comparison', desc: true }],
    isVisible,
    { id: 'name', desc: false }
  ))
  const changeHeader = computed(() => range.value === 'all' ? t('table.columns.allTimeChange') : t('table.columns.rangeChange', { range: range.value }))
  /** Selections over several categories show traded volumes; listing counts only when no item has a volume. */
  const showListings = computed(() => {
    if (!series.value.some(s => typeof s.listingCount === 'number')) return false
    const mixed = new Set(series.value.map(s => s.type)).size > 1
    return !mixed || !series.value.some(s => typeof s.volumePrimaryValue === 'number')
  })
  const volumeHeader = computed(() => showListings.value ? t('table.columns.listings') : t('table.columns.tradedVolume'))

  const filteredRows = computed<CurrencyTableRow[]>(() => {
    const term = q.value.trim().toLowerCase()
    return series.value
      .filter(s => !term
        || s.name.toLowerCase().includes(term)
        || s.id.toLowerCase().includes(term)
        || Boolean(s.baseType?.toLowerCase().includes(term)))
      .map((s) => {
        const mini = seriesForRange(s)
        return {
          id: s.id,
          type: s.type,
          name: s.name,
          image: s.image,
          baseType: s.baseType,
          tradeUrl: s.tradeUrl,
          price: s.primaryValue,
          conversion: s.conversion,
          volume: showListings.value ? s.listingCount : s.volumePrimaryValue,
          change: mini.change,
          sparkline: mini.sparkline
        }
      })
  })

  const columnHelper = createColumnHelper<typeof features, CurrencyTableRow>()
  const allColumns = columnHelper.columns([
    columnHelper.accessor('name', { header: () => t('table.columns.name'), enableSorting: true, sortFn: 'alphanumeric' }),
    columnHelper.accessor('price', { header: () => t('table.columns.price'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor(row => row.price, { id: 'comparison', header: () => t('table.columns.conversion'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('change', { header: () => changeHeader.value, enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('volume', { header: () => volumeHeader.value, enableSorting: true, sortFn: 'basic', sortUndefined: 'last' })
  ])
  const columns = computed(() => allColumns.filter((_, index) => isVisible(columnIds[index]!)))

  const table = useTable({
    features,
    data: filteredRows,
    columns,
    state: computed(() => ({ sorting: activeSorting.value })),
    onSortingChange: (updater) => {
      sorting.value = typeof updater === 'function' ? updater(activeSorting.value) : updater
    },
    getRowId: (row: CurrencyTableRow) => row.id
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

  return { q, sorting: activeSorting, table, sortIcon, ariaSort, showListings, droppedColumns, compact }
}
