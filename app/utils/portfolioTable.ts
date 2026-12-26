import type { ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { portfolioKey, type PortfolioRow } from '~/utils/portfolio'
import { seriesForRange } from '~/utils/rates'
import { STASH_LAYOUT_IDS, type StashLayoutId } from '~/utils/stashLayouts'
import { amountsInOtherTabs, type StashTabRecords } from '~/utils/stashTabs'

export const PORTFOLIO_PAGE_SIZES = [25, 50, 100, 250] as const
export const PORTFOLIO_DEFAULT_PAGE_SIZE = 50

/** Every position, one stash tab or the positions that are in no remembered tab. */
export type StashFilter = 'all' | 'none' | StashLayoutId

export interface PortfolioTableRow extends PortfolioRow {
  category: string
  /** Base type and rarity, shown below the name. */
  detail: string
  /** Price change over the chosen range from the recorded history. */
  change?: number
  sparkline: Array<number | null>
  /** Amount in the chosen stash tab, set when the item also lies in another one. */
  tabAmount?: number
}

export interface PortfolioTableOptions {
  histories: Partial<Record<ExchangeType, HistoryApiResponse>>
  targetId: string
  categoryLabel: (type: ExchangeType) => string
  rarityLabel: (position: PortfolioRow['position']) => string | null | undefined
}

export function buildPortfolioTableRows(rows: PortfolioRow[], options: PortfolioTableOptions): PortfolioTableRow[] {
  return rows.map((row) => {
    const { type, id } = row.position
    const trend = seriesForRange({ sparkline: [], history: options.histories[type]?.points[id] ?? [] })
    return {
      ...row,
      category: options.categoryLabel(type),
      detail: [row.hint !== row.name ? row.hint : undefined, options.rarityLabel(row.position)].filter(Boolean).join(' · '),
      change: id === options.targetId ? 0 : trend.change,
      sparkline: trend.sparkline
    }
  })
}

/** Filters that match at least one position, with the number of positions; empty without remembered tabs. */
export function stashFilterCounts(rows: PortfolioRow[], records: StashTabRecords): Array<{ id: StashFilter, count: number }> {
  const keys = new Set(rows.map(row => row.key))
  const inTabs = new Set<string>()
  const tabs: Array<{ id: StashFilter, count: number }> = []
  for (const id of STASH_LAYOUT_IDS) {
    const items = new Set((records[id]?.items ?? []).map(portfolioKey).filter(key => keys.has(key)))
    for (const key of items) inTabs.add(key)
    if (items.size) tabs.push({ id, count: items.size })
  }
  if (!tabs.length) return []
  const outside = keys.size - inTabs.size
  return [{ id: 'all', count: keys.size }, ...tabs, ...(outside ? [{ id: 'none' as const, count: outside }] : [])]
}

export function filterPortfolioRows(
  rows: PortfolioTableRow[],
  records: StashTabRecords,
  options: { query: string, stash: StashFilter }
): PortfolioTableRow[] {
  const term = options.query.trim().toLowerCase()
  const { stash } = options
  let out = rows
  if (stash === 'none') {
    const inTabs = new Set(STASH_LAYOUT_IDS.flatMap(id => (records[id]?.items ?? []).map(portfolioKey)))
    out = out.filter(row => !inTabs.has(row.key))
  } else if (stash !== 'all') {
    const amounts = new Map((records[stash]?.items ?? []).map((item): [string, number] => [portfolioKey(item), item.amount]))
    const elsewhere = amountsInOtherTabs(records, stash)
    out = out.filter(row => amounts.has(row.key))
      .map(row => elsewhere.has(row.key) ? { ...row, tabAmount: amounts.get(row.key) } : row)
  }
  if (!term) return out
  return out.filter(row => [row.name, row.position.id, row.category, row.detail].some(text => text.toLowerCase().includes(term)))
}
