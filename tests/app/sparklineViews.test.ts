import { describe, expect, it } from 'vitest'
import type { ExchangeApiResponse, ExchangeLine, ExchangeType } from '~~/shared/types/poe'
import { buildMarketMapData } from '~/utils/marketMap'
import { buildMarketRowsFromExchange } from '~/utils/marketTable'
import { buildSeriesWithTargetSparkline, resolveLines, resolveTypicalCurrencyLines, seriesForRange } from '~/utils/rates'
import { buildWatchlistRows } from '~/utils/watchlist'

function exchange(type: ExchangeType, lines: ExchangeLine[], league = 'L'): ExchangeApiResponse {
  return {
    league,
    type,
    fetchedAt: 0,
    source: 'cache',
    provider: 'poe.ninja',
    sparklineWindowHours: 168,
    core: { primary: 'divine', rates: { exalted: 200, chaos: 20 }, items: [] },
    items: [],
    lines
  }
}

// Exalted halved against Divine; the rune rose 50 % against Exalted, so it fell 25 % against Divine.
const currency = exchange('Currency', [
  { id: 'divine', primaryValue: 1, maxVolumeCurrency: 'chaos', sparkline: { totalChange: 25, data: [0, 25] } },
  { id: 'exalted', primaryValue: 0.005, maxVolumeCurrency: 'divine', sparkline: { totalChange: -50, data: [0, -50] } },
  { id: 'chaos', primaryValue: 0.05, maxVolumeCurrency: 'divine', sparkline: { totalChange: -20, data: [0, -20] } }
])
const runes = exchange('Runes', [
  { id: 'iron', primaryValue: 0.05, maxVolumeCurrency: 'exalted', sparkline: { totalChange: 50, data: [0, 50] } },
  { id: 'steady', primaryValue: 0.1, maxVolumeCurrency: 'divine', sparkline: { totalChange: 0, data: [0, 0] } }
])

function changes(targetId: string, id: string, reference: ExchangeApiResponse | undefined): Array<number | undefined> {
  const options = { targetId, external: true, invert: false, currency: reference }
  const lines = resolveLines(runes, reference)
  const target = [...lines, ...resolveTypicalCurrencyLines(runes, reference)].find(line => line.id === targetId)!
  const series = buildSeriesWithTargetSparkline(lines.find(line => line.id === id)!, target, [], [], true)!
  return [
    seriesForRange(series).change,
    buildMarketRowsFromExchange(runes, undefined, options).find(row => row.id === id)?.change,
    buildMarketMapData(runes, undefined, options).items.find(item => item.id === id)?.change,
    buildWatchlistRows([{ type: 'Runes', id }], { Runes: { exchange: runes, external: true, loading: false, error: false } }, options)[0]?.change
  ]
}

describe('7 day change of other categories', () => {
  it.each([
    ['exalted', 'iron', 50],
    ['divine', 'iron', -25],
    ['chaos', 'iron', -6.25],
    ['exalted', 'steady', 100],
    ['steady', 'iron', -25]
  ])('is the same in every view against %s for %s', (targetId, id, expected) => {
    // The watchlist only offers typical targets.
    const values = changes(targetId, id, currency).slice(0, targetId === 'steady' ? 3 : 4)
    for (const value of values) expect(value).toBeCloseTo(expected)
  })

  it('keeps prices and the provider trend while the currency exchange is missing or from another league', () => {
    for (const reference of [undefined, { ...currency, league: 'Other' }]) {
      for (const value of changes('divine', 'iron', reference)) expect(value).toBeCloseTo(50)
    }
    expect(buildMarketRowsFromExchange(runes, undefined, { targetId: 'divine', external: true, invert: false }).map(row => row.rate)).toEqual([0.05, 0.1])
  })

  it('gives typical targets their own trend but the price of the category', () => {
    const [divine, exalted] = resolveTypicalCurrencyLines({ ...runes, core: { ...runes.core, rates: { exalted: 250, chaos: 20 } } }, currency)
    expect(divine!.sparkline).toEqual([0, 0])
    expect(exalted!.sparkline).toEqual([0, -50])
    expect(exalted!.primaryValue).toBeCloseTo(0.004)
  })
})
