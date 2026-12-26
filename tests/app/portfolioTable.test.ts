import { describe, expect, it } from 'vitest'
import type { ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { buildPortfolioTableRows, filterPortfolioRows, stashFilterCounts, type PortfolioTableOptions } from '~/utils/portfolioTable'
import type { PortfolioPosition, PortfolioRow } from '~/utils/portfolio'
import type { StashTabRecords } from '~/utils/stashTabs'

const HOUR = 60 * 60 * 1000

function position(type: ExchangeType, id: string, amount: number): PortfolioPosition {
  return { type, id, amount }
}

function row(item: PortfolioPosition, extra: Partial<PortfolioRow> = {}): PortfolioRow {
  return { key: `${item.type}:${item.id}`, position: item, name: item.id, status: 'ok', unitValue: 1, value: item.amount, share: 0, ...extra }
}

const ROWS = [
  row(position('Currency', 'divine', 12), { name: 'Divine Orb' }),
  row(position('Currency', 'exalted', 30), { name: 'Exalted Orb' }),
  row(position('Runes', 'iron', 4), { name: 'Iron Rune', hint: 'Rune' }),
  row(position('Essences', 'body', 2), { name: 'Essence of the Body' })
]

const RECORDS: StashTabRecords = {
  currency: { at: 1, items: [position('Currency', 'divine', 10), position('Currency', 'exalted', 30), position('Currency', 'gone', 1)] },
  runes: { at: 2, items: [position('Runes', 'iron', 4), position('Currency', 'divine', 2)] },
  abyss: { at: 3, items: [] }
}

function options(overrides: Partial<PortfolioTableOptions> = {}): PortfolioTableOptions {
  return { histories: {}, targetId: 'exalted', categoryLabel: type => `Cat ${type}`, rarityLabel: () => null, ...overrides }
}

const table = buildPortfolioTableRows(ROWS, options())
const ids = (rows: PortfolioRow[]) => rows.map(item => item.position.id)

describe('buildPortfolioTableRows', () => {
  it('adds category, detail and the price change of the recorded history', () => {
    const history = {
      points: { divine: [{ t: HOUR, v: 110, o: 100 }, { t: 2 * HOUR, v: 150 }] }
    } as unknown as HistoryApiResponse
    const rows = buildPortfolioTableRows(ROWS, options({
      histories: { Currency: history },
      rarityLabel: item => item.id === 'iron' ? 'Rare' : null
    }))
    expect(rows[0]).toMatchObject({ category: 'Cat Currency', detail: '', sparkline: [110, 150] })
    expect(rows[0]!.change).toBeCloseTo(50)
    expect(rows[1]!.change).toBe(0)
    expect(rows[2]).toMatchObject({ detail: 'Rune · Rare', sparkline: [] })
    expect(rows[2]!.change).toBeUndefined()
  })
})

describe('stashFilterCounts', () => {
  it('lists tabs that hold positions of the portfolio and the rest', () => {
    expect(stashFilterCounts(ROWS, RECORDS)).toEqual([
      { id: 'all', count: 4 },
      { id: 'currency', count: 2 },
      { id: 'runes', count: 2 },
      { id: 'none', count: 1 }
    ])
  })

  it('leaves out "no tab" when every position is in one, and everything without remembered tabs', () => {
    expect(stashFilterCounts(ROWS.slice(0, 3), RECORDS).map(filter => filter.id)).toEqual(['all', 'currency', 'runes'])
    expect(stashFilterCounts(ROWS, {})).toEqual([])
    expect(stashFilterCounts(ROWS, { abyss: { at: 3, items: [] } })).toEqual([])
  })
})

describe('filterPortfolioRows', () => {
  it('shows one tab and names the amount there for items that also lie elsewhere', () => {
    const rows = filterPortfolioRows(table, RECORDS, { query: '', stash: 'runes' })
    expect(ids(rows)).toEqual(['divine', 'iron'])
    expect(rows.map(item => item.tabAmount)).toEqual([2, undefined])
    expect(rows[0]!.position.amount).toBe(12)
  })

  it('shows positions outside of all tabs', () => {
    expect(ids(filterPortfolioRows(table, RECORDS, { query: '', stash: 'none' }))).toEqual(['body'])
  })

  it('searches name, category and detail together with the tab', () => {
    expect(ids(filterPortfolioRows(table, RECORDS, { query: ' ORB ', stash: 'all' }))).toEqual(['divine', 'exalted'])
    expect(ids(filterPortfolioRows(table, RECORDS, { query: 'cat runes', stash: 'all' }))).toEqual(['iron'])
    expect(ids(filterPortfolioRows(table, RECORDS, { query: 'orb', stash: 'runes' }))).toEqual(['divine'])
  })
})
