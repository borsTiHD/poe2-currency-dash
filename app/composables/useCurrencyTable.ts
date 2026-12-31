import type { CurrencySeries, ExchangeType } from '~~/shared/types/poe'
import type { PriceConversion } from '~~/shared/utils/priceOrigin'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { seriesForRange } from '~/utils/rates'
import { CURRENCY_TABLE_FIT, SPARKLINE_COLUMN_WIDTH, type CurrencyColumnId } from '~/utils/tableColumns'
import { useFittedTable, fittedColumnHelper } from '~/composables/useFittedTable'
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

const COLUMN_IDS: CurrencyColumnId[] = ['name', 'price', 'comparison', 'change', 'volume']

export function useCurrencyTable(
  series: Ref<CurrencySeries[]>,
  range: Ref<RangeMode>,
  /** Available table width in px, 0 while unknown. */
  width: Ref<number>
) {
  const { t } = useI18n()
  const q = ref('')
  const { isColumnHidden } = useLayoutPreferences()
  const chosen = computed(() => COLUMN_IDS.filter(id => id === 'name' || !isColumnHidden('currency', id)))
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

  const columnHelper = fittedColumnHelper<CurrencyTableRow>()
  const columns = columnHelper.columns([
    columnHelper.accessor('name', { header: () => t('table.columns.name'), enableSorting: true, sortFn: 'alphanumeric' }),
    columnHelper.accessor('price', { header: () => t('table.columns.price'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor(row => row.price, { id: 'comparison', header: () => t('table.columns.conversion'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('change', { header: () => changeHeader.value, enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('volume', { header: () => volumeHeader.value, enableSorting: true, sortFn: 'basic', sortUndefined: 'last' })
  ])

  const fitted = useFittedTable({
    rows: filteredRows,
    rowId: row => row.id,
    columns,
    columnIds: COLUMN_IDS,
    chosen,
    width,
    fit: CURRENCY_TABLE_FIT,
    extraWidth: () => chosen.value.includes('change') ? SPARKLINE_COLUMN_WIDTH : 0,
    defaultSorting: [{ id: 'price', desc: true }],
    fallbackSorting: [{ id: 'price', desc: true }, { id: 'comparison', desc: true }]
  })

  return { ...fitted, q, showListings }
}
