import { describe, expect, it } from 'vitest'
import { droppedMarketColumns, type MarketColumnId } from '~/utils/marketColumns'

const ALL: MarketColumnId[] = ['name', 'category', 'price', 'change', 'volume', 'gggVolume', 'gggStock', 'gggSwing', 'listings']

describe('droppedMarketColumns', () => {
  it('keeps every column when there is room or the width is not known yet', () => {
    expect(droppedMarketColumns(ALL, 1364, false)).toEqual([])
    expect(droppedMarketColumns(ALL, 0, false)).toEqual([])
  })

  it('drops the least important columns first and only as many as needed', () => {
    expect(droppedMarketColumns(ALL, 1204, false)).toEqual(['gggSwing'])
    expect(droppedMarketColumns(ALL, 960, false)).toEqual(['gggSwing', 'category', 'gggVolume'])
  })

  it('never drops name, price and change', () => {
    expect(droppedMarketColumns(ALL, 346, true)).toEqual(['gggSwing', 'category', 'gggVolume', 'gggStock', 'listings', 'volume'])
  })

  it('counts the sparkline and frees room when columns are hidden by choice', () => {
    const columns = ALL.filter(id => id !== 'listings')
    expect(droppedMarketColumns(columns, 1240, false)).toEqual([])
    expect(droppedMarketColumns(columns, 1240, true)).toEqual(['gggSwing'])
    expect(droppedMarketColumns(ALL.filter(id => id !== 'category'), 1204, false)).toEqual([])
  })
})
