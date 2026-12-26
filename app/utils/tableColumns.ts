/**
 * Column fitting for the wide tables: instead of scrolling horizontally they leave out side columns.
 * `widths` are the px a column needs including its padding (longest usual content in both languages);
 * `dropOrder` lists the columns that give way, least important first. Columns not listed always stay.
 */
export interface TableFit<T extends string> {
  widths: Record<T, number>
  dropOrder: readonly T[]
}

export interface FittedColumns<T extends string> {
  dropped: T[]
  /** Even the columns that always stay do not fit: names wrap and row extras are left out. */
  compact: boolean
}

export type MarketColumnId = 'name' | 'category' | 'price' | 'change' | 'volume' | 'gggVolume' | 'gggStock' | 'gggSwing' | 'listings'

export const MARKET_TABLE_FIT: TableFit<MarketColumnId> = {
  widths: { name: 310, category: 175, price: 110, change: 128, volume: 114, gggVolume: 112, gggStock: 142, gggSwing: 138, listings: 104 },
  dropOrder: ['gggSwing', 'category', 'gggVolume', 'gggStock', 'listings', 'volume']
}

export type CurrencyColumnId = 'name' | 'price' | 'comparison' | 'change' | 'volume'

/** `comparison` repeats the price, so it goes first; the sparkline is counted separately. */
export const CURRENCY_TABLE_FIT: TableFit<CurrencyColumnId> = {
  widths: { name: 310, price: 120, comparison: 190, change: 128, volume: 160 },
  dropOrder: ['comparison', 'volume']
}

export type ArbitrageColumnId = 'item' | 'cycle' | 'result' | 'gold' | 'excess' | 'direct' | 'indirect' | 'deviation' | 'volume' | 'span' | 'history'

/** `cycle` moves into a line below the row when it does not fit. */
export const ARBITRAGE_TABLE_FIT: TableFit<ArbitrageColumnId> = {
  widths: { item: 250, cycle: 280, result: 182, gold: 162, excess: 108, direct: 80, indirect: 80, deviation: 96, volume: 80, span: 110, history: 108 },
  dropOrder: ['span', 'indirect', 'volume', 'deviation', 'direct', 'cycle', 'history', 'gold']
}

export type PortfolioColumnId = 'name' | 'category' | 'amount' | 'price' | 'change' | 'value' | 'share' | 'actions'

export const PORTFOLIO_TABLE_FIT: TableFit<PortfolioColumnId> = {
  widths: { name: 290, category: 175, amount: 120, price: 116, change: 128, value: 120, share: 148, actions: 60 },
  dropOrder: ['category', 'share', 'price', 'change']
}

/** Space of the sparkline in a change column. */
export const SPARKLINE_COLUMN_WIDTH = 115

/** Columns to leave out so the table fits into `width` (px); nothing changes while the width is unknown (0). */
export function fitColumns<T extends string>(columns: readonly T[], width: number, fit: TableFit<T>, extra = 0): FittedColumns<T> {
  if (width <= 0) return { dropped: [], compact: false }
  let needed = columns.reduce((sum, id) => sum + fit.widths[id], extra)
  const dropped: T[] = []
  for (const id of fit.dropOrder) {
    if (needed <= width) break
    if (!columns.includes(id)) continue
    needed -= fit.widths[id]
    dropped.push(id)
  }
  return { dropped, compact: needed > width }
}
