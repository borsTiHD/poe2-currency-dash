import type { MarketRow } from '~/utils/marketTable'
import { MARKET_TABLE_FIT, SPARKLINE_COLUMN_WIDTH, type MarketColumnId } from '~/utils/tableColumns'
import { useFittedTable, fittedColumnHelper } from '~/composables/useFittedTable'
import { useLayoutPreferences } from '~/composables/useLayoutPreferences'

const COLUMN_IDS: MarketColumnId[] = ['name', 'category', 'price', 'change', 'volume', 'gggVolume', 'gggStock', 'gggSwing', 'listings']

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
  const chosen = computed(() => COLUMN_IDS.filter(id => id === 'name' || (available(id) && !isColumnHidden('market', id))))
  const availableColumns = computed(() => COLUMN_IDS.filter(id => id !== 'name' && available(id)))
  const hasSparkline = computed(() => rows.value.some(row => row.sparkline.length > 0))

  const defaultSorting = computed(() => {
    if (showVolume.value) return [{ id: 'volume', desc: true }]
    if (showListings.value) return [{ id: 'listings', desc: true }]
    return [{ id: 'price', desc: true }]
  })

  const columnHelper = fittedColumnHelper<MarketRow>()
  const columns = columnHelper.columns([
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

  const fitted = useFittedTable({
    rows,
    rowId: row => row.key,
    columns,
    columnIds: COLUMN_IDS,
    chosen,
    width: options.width,
    fit: MARKET_TABLE_FIT,
    extraWidth: () => hasSparkline.value && chosen.value.includes('change') ? SPARKLINE_COLUMN_WIDTH : 0,
    defaultSorting,
    fallbackSorting: () => [...defaultSorting.value, { id: 'price', desc: true }],
    paging: options
  })

  return { ...fitted, availableColumns }
}
