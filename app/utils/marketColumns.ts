export type MarketColumnId = 'name' | 'category' | 'price' | 'change' | 'volume' | 'gggVolume' | 'gggStock' | 'gggSwing' | 'listings'

/** Space a column needs including its padding (px, longest usual content in both languages). */
const COLUMN_WIDTHS: Record<MarketColumnId, number> = {
  name: 310,
  category: 175,
  price: 110,
  change: 128,
  volume: 114,
  gggVolume: 112,
  gggStock: 142,
  gggSwing: 138,
  listings: 104
}
const SPARKLINE_WIDTH = 115

/** Columns that give way first when the table is too wide; name, price and change always stay. */
const DROP_ORDER: MarketColumnId[] = ['gggSwing', 'category', 'gggVolume', 'gggStock', 'listings', 'volume']

/** Below this table width the name wraps and row shortcuts are left out. */
export const MARKET_COMPACT_WIDTH = 540

/** Columns left out so the table fits into `width` without horizontal scrolling; none while the width is unknown (0). */
export function droppedMarketColumns(columns: MarketColumnId[], width: number, sparkline: boolean): MarketColumnId[] {
  if (width <= 0) return []
  let needed = columns.reduce((sum, id) => sum + COLUMN_WIDTHS[id], sparkline ? SPARKLINE_WIDTH : 0)
  const dropped: MarketColumnId[] = []
  for (const id of DROP_ORDER) {
    if (needed <= width) break
    if (!columns.includes(id)) continue
    needed -= COLUMN_WIDTHS[id]
    dropped.push(id)
  }
  return dropped
}
