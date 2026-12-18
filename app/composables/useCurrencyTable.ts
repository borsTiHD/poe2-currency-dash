import {
  createColumnHelper,
  getCoreRowModel,
  getSortedRowModel,
  useVueTable,
  type SortingState
} from '@tanstack/vue-table'
import type { CurrencySeries } from '~~/shared/types/poe'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { seriesForRange } from '~/utils/rates'

export interface CurrencyTableRow {
  id: string
  name: string
  image?: string
  baseType?: string
  tradeUrl?: string
  price: number
  volume?: number
  change?: number
  sparkline: Array<number | null>
}

export function useCurrencyTable(
  series: Ref<CurrencySeries[]>,
  range: Ref<RangeMode>,
  volumeUnit: Ref<string | null>
) {
  const { t } = useI18n()
  const q = ref('')
  const sorting = ref<SortingState>([{ id: 'price', desc: true }])
  const changeHeader = computed(() => range.value === 'all' ? t('table.columns.allTimeChange') : t('table.columns.rangeChange', { range: range.value }))
  const showListings = computed(() => series.value.some(s => typeof s.listingCount === 'number'))
  const volumeHeader = computed(() => {
    if (showListings.value) return t('table.columns.listings')
    return volumeUnit.value ? t('table.columns.tradedVolumeUnit', { unit: volumeUnit.value }) : t('table.columns.tradedVolume')
  })

  const filteredRows = computed<CurrencyTableRow[]>(() => {
    const term = q.value.trim().toLowerCase()
    return series.value
      .filter(s => !term
        || s.name.toLowerCase().includes(term)
        || s.id.toLowerCase().includes(term)
        || Boolean(s.baseType?.toLowerCase().includes(term)))
      .map((s) => {
        const mini = seriesForRange(s, range.value)
        return {
          id: s.id,
          name: s.name,
          image: s.image,
          baseType: s.baseType,
          tradeUrl: s.tradeUrl,
          price: s.primaryValue,
          volume: showListings.value ? s.listingCount : s.volumePrimaryValue,
          change: mini.change,
          sparkline: mini.sparkline
        }
      })
  })

  const columnHelper = createColumnHelper<CurrencyTableRow>()
  const columns = [
    columnHelper.accessor('name', { header: () => t('table.columns.name'), enableSorting: true, sortingFn: 'alphanumeric' }),
    columnHelper.accessor('price', { header: () => t('table.columns.price'), enableSorting: true, sortUndefined: 'last' }),
    columnHelper.accessor(row => row.price, { id: 'comparison', header: () => t('table.columns.conversion'), enableSorting: true, sortUndefined: 'last' }),
    columnHelper.accessor('change', { header: () => changeHeader.value, enableSorting: true, sortUndefined: 'last' }),
    columnHelper.accessor('volume', { header: () => volumeHeader.value, enableSorting: true, sortUndefined: 'last' })
  ]

  const table = useVueTable({
    get data() {
      return filteredRows.value
    },
    columns,
    state: {
      get sorting() {
        return sorting.value
      }
    },
    onSortingChange: (updater) => {
      sorting.value = typeof updater === 'function' ? updater(sorting.value) : updater
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: row => row.id
  })

  function sortIcon(id: string): string {
    const sorted = sorting.value.find(s => s.id === id)
    if (!sorted) return 'i-lucide-chevrons-up-down'
    return sorted.desc ? 'i-lucide-arrow-down' : 'i-lucide-arrow-up'
  }

  function ariaSort(id: string): 'ascending' | 'descending' | 'none' {
    const sorted = sorting.value.find(s => s.id === id)
    if (!sorted) return 'none'
    return sorted.desc ? 'descending' : 'ascending'
  }

  return { q, sorting, table, sortIcon, ariaSort, showListings }
}
