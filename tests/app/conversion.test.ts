import { describe, expect, it } from 'vitest'
import type { ExchangeApiResponse, ExchangeLine, MarketApiResponse } from '~~/shared/types/poe'
import { directComparison } from '~/utils/conversion'
import { buildMarketRowsFromExchange, buildMarketRowsFromOverview } from '~/utils/marketTable'
import { buildSeriesWithTargetSparkline, resolveLines, resolveTypicalCurrencyLines } from '~/utils/rates'

function exchange(type: ExchangeApiResponse['type'], lines: ExchangeLine[]): ExchangeApiResponse {
  return { league: 'L', type, fetchedAt: 0, source: 'cache', provider: 'poe.ninja', sparklineWindowHours: 168, core: { primary: 'divine', rates: { exalted: 250, chaos: 25 }, items: [] }, items: [], lines }
}

describe('directComparison', () => {
  const conversion = { tradeCurrency: 'chaos' as const, rate: 0.2, directRate: 0.25 }

  it('compares the direct rate with the price shown', () => {
    const result = directComparison(conversion)
    expect(result?.value).toBe(0.25)
    expect(result?.percent).toBeCloseTo(25)
  })

  it('follows the display direction and the amount', () => {
    const result = directComparison(conversion, { invert: true, amount: 10 })
    expect(result?.value).toBe(40)
    expect(result?.percent).toBeCloseTo(-20)
  })

  it('tells too few trades from an unknown rate', () => {
    expect(directComparison({ ...conversion, directRate: null })).toBeNull()
    expect(directComparison({ tradeCurrency: 'chaos', rate: 0.2 })).toBeUndefined()
  })
})

describe('converted prices in the views', () => {
  const runes = exchange('Runes', [
    { id: 'ggg', primaryValue: 0.2, tradeCurrency: 'chaos', directRates: { divine: 0.25 } },
    { id: 'ninja', primaryValue: 0.1, maxVolumeCurrency: 'exalted' },
    { id: 'plain', primaryValue: 1 }
  ])
  const conversions = (targetId: string) => Object.fromEntries(buildMarketRowsFromExchange(runes, undefined, { targetId, external: false, invert: false })
    .map(row => [row.id, row.conversion ?? null]))

  it('marks GGG and poe.ninja prices, not those without a known origin', () => {
    expect(conversions('divine')).toEqual({ ggg: { tradeCurrency: 'chaos', rate: 0.2, directRate: 0.25 }, ninja: { tradeCurrency: 'exalted', rate: 0.1 }, plain: null })
    expect(conversions('chaos')).toMatchObject({ ggg: null, ninja: { tradeCurrency: 'exalted' }, plain: null })
  })

  it('hands the mark to the dashboard series', () => {
    const line = resolveLines(runes).find(entry => entry.id === 'ggg')!
    const target = resolveTypicalCurrencyLines(runes).find(entry => entry.id === 'divine')!
    expect(buildSeriesWithTargetSparkline(line, target, undefined)?.conversion).toEqual({ tradeCurrency: 'chaos', rate: 0.2, directRate: 0.25 })
  })

  it('marks the rows of all categories', () => {
    const market: MarketApiResponse = {
      league: 'L', range: '24h', generatedAt: 0, intervalMinutes: 60,
      categories: [{ type: 'Runes', status: 'ok', latestAt: 2, startAt: 1, itemCount: 2 }],
      references: { Runes: { start: { divine: 1, exalted: 0.004, chaos: 0.04 }, end: { divine: 1, exalted: 0.004, chaos: 0.04 } } },
      items: [
        { type: 'Runes', id: 'ggg', name: 'Rune', value: 0.2, startValue: 0.2, tradeCurrency: 'chaos', directRates: { divine: 0.25 } },
        { type: 'Runes', id: 'plain', name: 'Plain', value: 1, startValue: 1 }
      ]
    } as unknown as MarketApiResponse
    const rows = buildMarketRowsFromOverview(market, { targetId: 'divine', invert: false })
    expect(rows.map(row => row.conversion ?? null)).toEqual([{ tradeCurrency: 'chaos', rate: 0.2, directRate: 0.25 }, null])
  })
})
