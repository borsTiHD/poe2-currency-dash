import type { PortfolioTableRow } from '~/utils/portfolioTable'
import { fitColumns, PORTFOLIO_TABLE_FIT, SPARKLINE_COLUMN_WIDTH, type PortfolioColumnId } from '~/utils/tableColumns'
import { useFittedTable, fittedColumnHelper } from '~/composables/useFittedTable'
import { useLayoutPreferences } from '~/composables/useLayoutPreferences'

const COLUMN_IDS: PortfolioColumnId[] = ['name', 'category', 'amount', 'price', 'change', 'value', 'share', 'actions']
const OPTIONAL_COLUMNS: PortfolioColumnId[] = ['category', 'price', 'change', 'share']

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
  const chosen = computed(() => COLUMN_IDS.filter(id => !OPTIONAL_COLUMNS.includes(id) || !isColumnHidden('portfolio', id)))
  const hasSparkline = computed(() => rows.value.some(row => row.sparkline.length > 1))
  const withSparkline = computed(() => hasSparkline.value && chosen.value.includes('change')
    && !fitColumns(chosen.value, options.width.value, PORTFOLIO_TABLE_FIT, SPARKLINE_COLUMN_WIDTH).dropped.length)

  const columnHelper = fittedColumnHelper<PortfolioTableRow>()
  const columns = columnHelper.columns([
    columnHelper.accessor('name', { header: () => t('marketTable.columns.name'), enableSorting: true, sortFn: 'alphanumeric' }),
    columnHelper.accessor('category', { header: () => t('marketTable.columns.category'), enableSorting: true, sortFn: 'alphanumeric' }),
    columnHelper.accessor(row => row.position.amount, { id: 'amount', header: () => t('portfolio.amount'), enableSorting: true, sortFn: 'basic' }),
    columnHelper.accessor(row => row.unitValue ?? undefined, { id: 'price', header: () => t('table.columns.price'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor('change', { header: () => options.changeHeader.value, enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor(row => row.value ?? undefined, { id: 'value', header: () => t('portfolio.columns.value'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.accessor(row => row.share ?? undefined, { id: 'share', header: () => t('portfolio.columns.share'), enableSorting: true, sortFn: 'basic', sortUndefined: 'last' }),
    columnHelper.display({ id: 'actions', header: () => t('portfolio.columns.actions'), enableSorting: false })
  ])

  const fitted = useFittedTable({
    rows,
    rowId: row => row.key,
    columns,
    columnIds: COLUMN_IDS,
    chosen,
    width: options.width,
    fit: PORTFOLIO_TABLE_FIT,
    defaultSorting: [{ id: 'value', desc: true }],
    paging: options
  })

  return { ...fitted, withSparkline }
}
