import { describe, expect, it } from 'vitest'
import { ARBITRAGE_TABLE_FIT, CURRENCY_TABLE_FIT, fitColumns, MARKET_TABLE_FIT, PORTFOLIO_TABLE_FIT, SPARKLINE_COLUMN_WIDTH, type MarketColumnId } from '~/utils/tableColumns'

const ALL: MarketColumnId[] = ['name', 'category', 'price', 'change', 'volume', 'gggVolume', 'gggStock', 'gggSwing', 'listings']
const fit = (columns: MarketColumnId[], width: number, extra = 0) => fitColumns(columns, width, MARKET_TABLE_FIT, extra)

describe('fitColumns', () => {
  it('keeps every column when there is room or the width is not known yet', () => {
    expect(fit(ALL, 1364)).toEqual({ dropped: [], compact: false })
    expect(fit(ALL, 0)).toEqual({ dropped: [], compact: false })
  })

  it('drops the least important columns first and only as many as needed', () => {
    expect(fit(ALL, 1204).dropped).toEqual(['gggSwing'])
    expect(fit(ALL, 960).dropped).toEqual(['gggSwing', 'category', 'gggVolume'])
  })

  it('switches to the compact layout only when the fixed columns do not fit', () => {
    expect(fit(ALL, 346)).toEqual({ dropped: ['gggSwing', 'category', 'gggVolume', 'gggStock', 'listings', 'volume'], compact: true })
    expect(fit(ALL, 600).compact).toBe(false)
    expect(fit(ALL, 600, SPARKLINE_COLUMN_WIDTH).compact).toBe(true)
  })

  it('counts the sparkline and frees room when columns are hidden by choice', () => {
    const columns = ALL.filter(id => id !== 'listings')
    expect(fit(columns, 1240).dropped).toEqual([])
    expect(fit(columns, 1240, SPARKLINE_COLUMN_WIDTH).dropped).toEqual(['gggSwing'])
    expect(fit(ALL.filter(id => id !== 'category'), 1204).dropped).toEqual([])
  })

  it('never drops the core columns of any table', () => {
    for (const id of ['name', 'price', 'change'] as const) {
      expect(MARKET_TABLE_FIT.dropOrder).not.toContain(id)
      expect(CURRENCY_TABLE_FIT.dropOrder).not.toContain(id)
    }
    for (const id of ['name', 'amount', 'value', 'actions'] as const) expect(PORTFOLIO_TABLE_FIT.dropOrder).not.toContain(id)
    for (const id of ['item', 'result', 'excess'] as const) expect(ARBITRAGE_TABLE_FIT.dropOrder).not.toContain(id)
  })
})
