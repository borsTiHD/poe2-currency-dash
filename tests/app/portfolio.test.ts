import { describe, expect, it } from 'vitest'
import type { ExchangeApiResponse, ExchangeLine, ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { EXCHANGE_TYPES } from '~~/shared/types/constants'
import {
  MAX_PORTFOLIO_CATEGORIES,
  MAX_PORTFOLIO_POSITIONS,
  PORTFOLIO_FILL_FORWARD_MS,
  buildPortfolioExport,
  buildPortfolioHistory,
  normalizeAmount,
  parsePortfolioImport,
  parsePortfolioStore,
  portfolioChange,
  serializePortfolioStore,
  sortPortfolioRows,
  upsertPosition,
  valuePortfolio,
  type PortfolioPosition
} from '~/utils/portfolio'

const HOUR = 60 * 60 * 1000

function exchange(type: ExchangeType, lines: ExchangeLine[], rates: Record<string, number>): ExchangeApiResponse {
  return {
    league: 'L',
    type,
    fetchedAt: 0,
    source: 'cache',
    provider: 'poe.ninja',
    sparklineWindowHours: 168,
    core: { primary: 'divine', rates, items: [] } as unknown as ExchangeApiResponse['core'],
    lines
  } as unknown as ExchangeApiResponse
}

function history(type: ExchangeType, points: Record<string, Array<[number, number]>>): HistoryApiResponse {
  return {
    league: 'L',
    type,
    target: 'divine',
    points: Object.fromEntries(Object.entries(points).map(([id, list]) => [id, list.map(([t, v]) => ({ t, v }))])),
    volumes: {},
    snapshotCount: 0,
    snapshotIntervalMinutes: 60,
    resolutionMinutes: 60
  }
}

describe('portfolio storage', () => {
  it('validates, merges duplicates and keeps leagues apart', () => {
    const raw = JSON.stringify({
      leagues: {
        A: [
          { type: 'Currency', id: 'divine', amount: 2, name: 'Divine Orb' },
          { type: 'Currency', id: 'divine', amount: '1,5' },
          { type: 'Currency', id: 'chaos', amount: 0 },
          { type: 'Bogus', id: 'x', amount: 1 },
          { type: 'Runes', id: 'rune', amount: 3, image: 'javascript:alert(1)' }
        ],
        B: [],
        C: [{ type: 'Runes', id: 'rune', amount: 1, image: 'https://web.poecdn.com/x.png' }]
      }
    })
    const store = parsePortfolioStore(raw)
    expect(store).toEqual({
      A: [
        { type: 'Currency', id: 'divine', amount: 3.5, name: 'Divine Orb' },
        { type: 'Runes', id: 'rune', amount: 3 }
      ],
      C: [{ type: 'Runes', id: 'rune', amount: 1, image: 'https://web.poecdn.com/x.png' }]
    })
    expect(parsePortfolioStore(serializePortfolioStore(store))).toEqual(store)
    expect(parsePortfolioStore('{')).toEqual({})
    expect(normalizeAmount('-1')).toBeNull()
    expect(normalizeAmount(1e12)).toBe(1e9)
  })

  it('round-trips the export and accepts bare arrays on import', () => {
    const positions: PortfolioPosition[] = [{ type: 'Currency', id: 'divine', amount: 2, name: 'Divine Orb', image: 'https://x/y.png' }]
    expect(parsePortfolioImport(buildPortfolioExport('L', positions))).toEqual([{ type: 'Currency', id: 'divine', amount: 2, name: 'Divine Orb' }])
    expect(parsePortfolioImport('[{"type":"Runes","id":"r","amount":1}]')).toEqual([{ type: 'Runes', id: 'r', amount: 1 }])
    expect(parsePortfolioImport('{"foo":1}')).toBeNull()
    expect(parsePortfolioImport('nope')).toBeNull()
  })

  it('upserts positions within the limits', () => {
    const added = upsertPosition([], { type: 'Currency', id: 'divine', amount: 1 })
    expect(added.result).toBe('added')
    expect(upsertPosition(added.positions, { type: 'Currency', id: 'divine', amount: 5 })).toEqual({
      positions: [{ type: 'Currency', id: 'divine', amount: 5 }],
      result: 'updated'
    })
    expect(upsertPosition([], { type: 'Currency', id: 'divine', amount: 0 }).result).toBe('invalid')
    const full = Array.from({ length: MAX_PORTFOLIO_POSITIONS }, (_, i) => ({ type: 'Currency' as ExchangeType, id: `c${i}`, amount: 1 }))
    expect(upsertPosition(full, { type: 'Currency', id: 'new', amount: 1 }).result).toBe('limitPositions')
    const types = EXCHANGE_TYPES.slice(0, MAX_PORTFOLIO_CATEGORIES)
    const spread = types.map(type => ({ type, id: 'x', amount: 1 }))
    const other = EXCHANGE_TYPES.find(type => !types.includes(type))!
    expect(upsertPosition(spread, { type: other, id: 'y', amount: 1 }).result).toBe('limitCategories')
  })
})

describe('valuePortfolio', () => {
  const currency = exchange('Currency', [
    { id: 'divine', primaryValue: 1, name: 'Divine Orb' },
    { id: 'exalted', primaryValue: 0.004, name: 'Exalted Orb' }
  ] as ExchangeLine[], { exalted: 250 })
  const runes = exchange('Runes', [
    { id: 'rune', primaryValue: 0.02, name: 'Rune' }
  ] as ExchangeLine[], { exalted: 250 })
  const positions: PortfolioPosition[] = [
    { type: 'Currency', id: 'divine', amount: 2 },
    { type: 'Currency', id: 'exalted', amount: 500 },
    { type: 'Runes', id: 'rune', amount: 100 },
    { type: 'Runes', id: 'gone', amount: 1 },
    { type: 'Essences', id: 'ess', amount: 1 }
  ]

  it('values positions in the target and computes shares', () => {
    const valuation = valuePortfolio(positions, {
      Currency: { exchange: currency, loading: false, error: false },
      Runes: { exchange: runes, loading: false, error: false },
      Essences: { loading: true, error: false }
    }, 'exalted')
    const byId = Object.fromEntries(valuation.rows.map(row => [row.position.id, row]))
    expect(byId.divine!.value).toBeCloseTo(500)
    expect(byId.exalted!.value).toBeCloseTo(500)
    expect(byId.rune!.unitValue).toBeCloseTo(5)
    expect(byId.rune!.value).toBeCloseTo(500)
    expect(byId.gone!.status).toBe('missing')
    expect(byId.ess!.status).toBe('loading')
    expect(valuation.total).toBeCloseTo(1500)
    expect(valuation.valuedCount).toBe(3)
    expect(byId.divine!.share).toBeCloseTo(1 / 3)
    expect(sortPortfolioRows(valuation.rows, 'value')[0]!.value).toBeCloseTo(500)
    expect(sortPortfolioRows(valuation.rows, 'name').map(row => row.name)[0]).toBe('Divine Orb')
  })
})

describe('buildPortfolioHistory', () => {
  const positions: PortfolioPosition[] = [
    { type: 'Currency', id: 'divine', amount: 3 },
    { type: 'Currency', id: 'exalted', amount: 100 },
    { type: 'Runes', id: 'rune', amount: 10 },
    { type: 'Runes', id: 'new', amount: 1 }
  ]

  it('sums amount × close per bucket, fills short gaps and drops incomplete buckets', () => {
    const result = buildPortfolioHistory(positions, {
      Currency: history('Currency', { exalted: [[0, 0.01], [HOUR, 0.01], [2 * HOUR, 0.02]] }),
      Runes: history('Runes', { rune: [[HOUR, 1], [2 * HOUR + PORTFOLIO_FILL_FORWARD_MS + HOUR, 2]] })
    }, { targetId: 'divine' })
    expect(result.points).toEqual([
      { t: HOUR, v: 3 + 1 + 10 },
      { t: 2 * HOUR, v: 3 + 2 + 10 }
    ])
    expect(result.gapCount).toBe(2)
    expect(result.coveredKeys).toEqual(['Currency:divine', 'Currency:exalted', 'Runes:rune'])
    expect(result.missingKeys).toEqual(['Runes:new'])
    expect(portfolioChange(result.points)).toBeCloseTo(100 / 14)
  })

  it('reports the covered share of the current value and handles no history', () => {
    const valuation = { total: 20, valuedCount: 2, rows: [
      { key: 'Runes:rune', value: 15 },
      { key: 'Runes:new', value: 5 }
    ] } as unknown as Parameters<typeof buildPortfolioHistory>[2]['valuation']
    const result = buildPortfolioHistory(positions.slice(2), { Runes: history('Runes', { rune: [[0, 1]] }) }, { targetId: 'divine', valuation })
    expect(result.coveredShare).toBeCloseTo(0.75)
    expect(buildPortfolioHistory(positions, {}, { targetId: 'divine' })).toMatchObject({ points: [], coveredShare: 0 })
    expect(portfolioChange([])).toBeUndefined()
  })
})
