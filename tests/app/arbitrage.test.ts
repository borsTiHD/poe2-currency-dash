import { describe, expect, it } from 'vitest'
import type { GggArbitrageRow } from '~~/shared/types/poe'
import {
  ARBITRAGE_DEFAULTS,
  addArbitrageGold,
  arbitrageBreakEven,
  filterArbitrageGold,
  arbitrageLoopSteps,
  autoCycleAmount,
  arbitrageQuery,
  enrichArbitrageRows,
  filterArbitrageRows,
  mainCurrencyCycle,
  mainRate,
  medianOf,
  newestMainRates,
  parseArbitrageQuery,
  searchArbitrageRows,
  sortArbitrageRows,
  signedStreak,
  streakOf,
  arbitrageHistoryCell,
  tradesFromSteps
} from '~/utils/arbitrage'
import { arbitrageTrades, planArbitrageRows, planTrades } from '~/utils/arbitragePlan'
import { formatArbitrageAmount, formatArbitragePercent } from '~/utils/arbitrageFormat'

const leg = { units: 1000, hours: 24, itemStock: [500, 600] as [number, number], currencyStock: [5000, 6000] as [number, number], rateChange: 0 }

function row(name: string, extra: Partial<GggArbitrageRow> = {}): GggArbitrageRow {
  return {
    metadataId: name,
    name,
    via: 'divine',
    direct: 10,
    indirect: 10,
    deviation: 0,
    history: [0],
    volumeDirect: 1000,
    volumeLeg: 1000,
    latest: null,
    legs: { direct: leg, detour: leg },
    spanDirect: 1,
    spanLeg: 1,
    ...extra
  }
}

const rows = [
  row('A', { deviation: -20, direct: 8, indirect: 10, history: [-20, -20, -20] }),
  row('B', { deviation: -10, volumeLeg: 100, history: [-10, null] }),
  row('C', { deviation: 10, direct: 11, spanDirect: 4, history: [10, -10] }),
  row('D', { via: 'chaos', deviation: -5, direct: 0.5, spanLeg: null })
]

describe('arbitrage settings', () => {
  it('parses the URL query with defaults and validation', () => {
    expect(parseArbitrageQuery({})).toEqual(ARBITRAGE_DEFAULTS)
    const parsed = parseArbitrageQuery({ base: 'divine', window: '12', via: 'divine', minVol: '2', streak: 'x', amount: '-1', sort: 'streak', view: 'detail', q: 'orb' })
    expect(parsed).toMatchObject({ base: 'divine', window: 12, via: 'all', minVolume: 2, streakMin: 5, amount: 100, sort: 'streak', view: 'detail', query: 'orb' })
    expect(parseArbitrageQuery({ window: '2', base: 'mirror' })).toMatchObject({ window: 3, base: 'exalted' })
  })

  it('writes only changed settings into the query', () => {
    expect(arbitrageQuery(ARBITRAGE_DEFAULTS)).toEqual({})
    expect(arbitrageQuery({ ...ARBITRAGE_DEFAULTS, base: 'chaos', maxSpan: 2, query: ' x ' })).toEqual({ base: 'chaos', maxSpan: '2', q: 'x' })
  })

  it('keeps the plausibility settings in the URL query', () => {
    expect(arbitrageQuery({ ...ARBITRAGE_DEFAULTS, plausibleOnly: false, minUnits: 5, minHours: 0 })).toEqual({ plausible: '0', minUnits: '5', minHours: '0' })
    expect(parseArbitrageQuery({ plausible: '0', minUnits: '5', minHours: '25' })).toMatchObject({ plausibleOnly: false, minUnits: 5, minHours: 12 })
  })

  it('keeps a switched off ratio span in the URL query', () => {
    expect(arbitrageQuery({ ...ARBITRAGE_DEFAULTS, maxSpan: 0 })).toEqual({ maxSpan: '0' })
    expect(parseArbitrageQuery({ maxSpan: '0' }).maxSpan).toBe(0)
  })
})

describe('arbitrage rows', () => {
  it('filters by detour, volume, price and ratio span and searches names', () => {
    const base = { via: 'all' as const, minVolume: 0, minPrice: 0, maxSpan: 0 }
    expect(filterArbitrageRows(rows, base)).toHaveLength(4)
    expect(filterArbitrageRows(rows, { ...base, via: 'chaos' }).map(r => r.name)).toEqual(['D'])
    expect(filterArbitrageRows(rows, { ...base, minVolume: 500 }).map(r => r.name)).toEqual(['A', 'C', 'D'])
    expect(filterArbitrageRows(rows, { ...base, minPrice: 1 }).map(r => r.name)).toEqual(['A', 'B', 'C'])
    expect(filterArbitrageRows(rows, { ...base, maxSpan: 1.5 }).map(r => r.name)).toEqual(['A', 'B'])
    expect(searchArbitrageRows(rows, 'c').map(r => r.name)).toEqual(['C'])
  })

  it('derives notability, streak and loop direction against the median per detour', () => {
    expect(medianOf([3, 1, 2])).toBe(2)
    expect(medianOf([])).toBeNull()
    const enriched = enrichArbitrageRows(rows, 5)
    expect(enriched.map(r => r.excess)).toEqual([10, 0, 20, 0])
    expect(enriched.map(r => r.streak)).toEqual([3, 0, 1, 0])
    expect(enriched.map(r => r.excessHistory)).toEqual([[10, 10, 10], [0, null], [20, 0], [-5]])
    expect(enriched[0]).toMatchObject({ buyViaDetour: false, cycleFactor: 1.25 })
    expect(enriched[2]).toMatchObject({ buyViaDetour: true })
    expect(enriched[2]!.cycleFactor).toBeCloseTo(1.1)
    expect(sortArbitrageRows(enriched, 'excess').map(r => r.name)).toEqual(['C', 'A', 'B', 'D'])
    expect(sortArbitrageRows(enriched, 'streak')[0]!.name).toBe('A')
    expect(sortArbitrageRows(enriched, 'volume').at(-1)!.name).toBe('B')
  })

  it('signs the notability in loop direction and sorts loops that pay less than usual last', () => {
    const usual = Array.from({ length: 3 }, (_, index) => row(`U${index}`, { deviation: -10, direct: 9, history: [-10] }))
    const enriched = enrichArbitrageRows([
      ...usual,
      row('direct, less', { deviation: -2, direct: 9.8, history: [-2, -2, -2, -20] }),
      row('direct, more', { deviation: -30, direct: 7, history: [-30] }),
      row('detour, more', { deviation: 5, direct: 10.5, history: [5, 5, -30] })
    ], 5)
    const byName = new Map(enriched.map(r => [r.name, r]))
    expect(byName.get('direct, less')).toMatchObject({ buyViaDetour: false, excess: -8, streak: 3 })
    expect(byName.get('direct, more')).toMatchObject({ buyViaDetour: false, excess: 20 })
    expect(byName.get('detour, more')).toMatchObject({ buyViaDetour: true, excess: 15, excessHistory: [15, 15, -20], streak: 2 })
    expect(enriched.map(signedStreak)).toEqual([0, 0, 0, -3, 1, 2])
    expect(sortArbitrageRows(enriched, 'excess').map(r => r.name)).toEqual(['direct, more', 'detour, more', 'U0', 'U1', 'U2', 'direct, less'])
    expect(sortArbitrageRows(enriched, 'streak').map(r => r.name)).toEqual(['detour, more', 'direct, more', 'U0', 'U1', 'U2', 'direct, less'])
  })

  it('rates a history window against the limit', () => {
    expect([null, 5, -5, 5.1, -5.1].map(value => arbitrageHistoryCell(value, 5))).toEqual(['none', 'usual', 'usual', 'better', 'worse'])
  })

  it('counts a streak only in one direction and stops at gaps', () => {
    expect(streakOf([-10, -20, -6, 20], 5)).toBe(3)
    expect(streakOf([10, null, 10], 5)).toBe(1)
    expect(streakOf([2, 10], 5)).toBe(0)
    expect(streakOf([], 5)).toBe(0)
  })
})

describe('main currency loop', () => {
  const rates = { exaltedPerDivine: 300, chaosPerDivine: 20, exaltedPerChaos: 16 }

  it('reads rates in both directions', () => {
    expect(mainRate(rates, 'divine', 'exalted')).toBe(300)
    expect(mainRate(rates, 'exalted', 'divine')).toBeCloseTo(1 / 300)
    expect(mainRate(rates, 'exalted', 'exalted')).toBe(1)
    expect(mainRate({ ...rates, exaltedPerChaos: null }, 'exalted', 'chaos')).toBeNull()
  })

  it('walks Ex -> Divine -> Chaos -> Ex and back the other way', () => {
    const forward = mainCurrencyCycle(rates, ['exalted', 'divine', 'chaos'], 3000)!
    expect(forward.steps.map(step => step.currency)).toEqual(['exalted', 'divine', 'chaos', 'exalted'])
    expect(forward.steps.map(step => step.amount)).toEqual([3000, 10, 200, 3200])
    expect(forward.change).toBeCloseTo(6.667, 2)
    const backward = mainCurrencyCycle(rates, ['exalted', 'chaos', 'divine'], 3200)!
    expect(backward.steps.at(-1)!.amount).toBeCloseTo(3000)
    expect(mainCurrencyCycle({ ...rates, chaosPerDivine: null }, ['exalted', 'divine', 'chaos'], 1)).toBeNull()
  })

  it('formats amounts and percentages', () => {
    expect(formatArbitrageAmount(1234.5, 'en')).toBe('1,235')
    expect(formatArbitrageAmount(12.345, 'en')).toBe('12.35')
    expect(formatArbitrageAmount(0.012345, 'en')).toBe('0.0123')
    expect(formatArbitragePercent(8.25, 'en')).toBe('+8.3 %')
    expect(formatArbitragePercent(-1, 'en', ' pp')).toBe('-1.0 pp')
    expect(formatArbitragePercent(null, 'en')).toBe('–')
  })
})

describe('arbitrage loop steps', () => {
  const rates = { exaltedPerDivine: 300, chaosPerDivine: 20, exaltedPerChaos: 16 }
  const [overDetour, direct] = enrichArbitrageRows([
    row('Omen', { direct: 8, indirect: 6, deviation: 33 }),
    row('Rune', { direct: 6, indirect: 8, deviation: -25 })
  ], 5)

  it('walks base -> detour -> item -> base when the detour is cheaper', () => {
    const steps = arbitrageLoopSteps(overDetour!, 'exalted', { window: rates, latest: null }, 300)!
    expect(steps.map(step => step.kind === 'item' ? 'item' : step.currency)).toEqual(['exalted', 'divine', 'item', 'exalted'])
    expect(steps.map(step => step.amount)).toEqual([300, 1, 50, 400])
  })

  it('walks base -> item -> detour -> base when the direct way is cheaper', () => {
    const steps = arbitrageLoopSteps(direct!, 'exalted', { window: rates, latest: null }, 300)!
    expect(steps.map(step => step.kind === 'item' ? 'item' : step.currency)).toEqual(['exalted', 'item', 'divine', 'exalted'])
    expect(steps.map(step => step.amount)).toEqual([300, 50, expect.closeTo(4 / 3), 400])
    expect(arbitrageLoopSteps(direct!, 'exalted', { window: null, latest: rates }, 300)).toBeNull()
  })

  it('values the loop at the newest hour but keeps notability and direction of the window', () => {
    const newest = { exaltedPerDivine: 200, chaosPerDivine: 20, exaltedPerChaos: 10 }
    const [moved, turned] = enrichArbitrageRows([
      row('Moved', { direct: 8, indirect: 6, deviation: 33, latest: { direct: 8, indirect: 7.5 } }),
      row('Turned', { direct: 8, indirect: 6, deviation: 33, latest: { direct: 6, indirect: 7.5 } })
    ], 5)
    expect(moved).toMatchObject({ usesLatest: true, buyViaDetour: true, excess: 0, deviation: 33, drift: 25 })
    const steps = arbitrageLoopSteps(moved!, 'exalted', { window: rates, latest: newest }, 300)!
    expect(steps.map(step => step.amount)).toEqual([300, 1.5, 40, 320])
    expect(turned).toMatchObject({ buyViaDetour: true, cycleFactor: 0.8 })
    expect(turned!.drift).toBeCloseTo(-25)
  })

  it('names the worst purchase that still returns the start amount', () => {
    const steps = arbitrageLoopSteps(overDetour!, 'exalted', { window: rates, latest: null }, 300)!
    const limit = arbitrageBreakEven(arbitrageTrades(steps))!
    expect(limit.currency).toBe('divine')
    expect(limit.minItems * overDetour!.loopDirect).toBeCloseTo(300)
    expect(limit.minItems * limit.maxPrice).toBeCloseTo(1)
    const reverse = arbitrageLoopSteps(direct!, 'exalted', { window: rates, latest: null }, 300)!
    expect(arbitrageBreakEven(arbitrageTrades(reverse))).toMatchObject({ currency: 'exalted', maxPrice: 8, minItems: 0.125 })
    expect(arbitrageBreakEven([])).toBeNull()
  })

  it('uses the newest main currency rates only when all are known', () => {
    const newest = { exaltedPerDivine: 200, chaosPerDivine: 20, exaltedPerChaos: 10 }
    expect(newestMainRates({ window: rates, latest: newest })).toBe(newest)
    expect(newestMainRates({ window: rates, latest: { ...newest, chaosPerDivine: null } })).toBe(rates)
    expect(newestMainRates({ window: null, latest: null })).toBeNull()
  })
})

describe('auto loop amount', () => {
  it('finds the smallest whole start amount with whole units of the most valuable currency in both directions', () => {
    const rates = { exaltedPerDivine: 300, chaosPerDivine: 20, exaltedPerChaos: 16 }
    const result = autoCycleAmount(rates, 'exalted')!
    expect(result.target).toBe('divine')
    expect(result.error).toBeLessThanOrEqual(0.05)
    expect(result.amount).toBe(304)
    expect(result.targetAmounts.map(Math.round)).toEqual([1, 1])
    expect(autoCycleAmount(rates, 'exalted')).toEqual(result)
  })

  it('uses the next valuable currency when the start is the most valuable one', () => {
    const result = autoCycleAmount({ exaltedPerDivine: 300, chaosPerDivine: 25, exaltedPerChaos: 12 }, 'divine')!
    expect(result).toMatchObject({ target: 'chaos', amount: 1 })
    expect(result.targetAmounts).toEqual([25, 25])
  })

  it('needs all main currency rates', () => {
    expect(autoCycleAmount({ exaltedPerDivine: 300, chaosPerDivine: null, exaltedPerChaos: 12 }, 'exalted')).toBeNull()
  })
})

describe('trades from steps', () => {
  it('pairs consecutive steps as give/get trades', () => {
    expect(tradesFromSteps([{ name: 'A', amount: 1 }, { name: 'B', amount: 2 }, { name: 'C', amount: 3 }])).toEqual([
      { give: { name: 'A', amount: 1 }, get: { name: 'B', amount: 2 } },
      { give: { name: 'B', amount: 2 }, get: { name: 'C', amount: 3 } }
    ])
  })
})

describe('gold per cycle', () => {
  const enriched = enrichArbitrageRows([
    row('Cheap', { direct: 110, indirect: 100 }),
    row('Pricey', { direct: 120, indirect: 100 }),
    row('Unknown', { direct: 105, indirect: 100 })
  ], 5)
  const gold: Record<string, number | null> = { Cheap: 1000, Pricey: 4000, Unknown: null }
  const withGold = addArbitrageGold(enriched, r => gold[r.name]!, r => 100 * (r.cycleFactor - 1))

  it('relates the paper profit to the gold fee', () => {
    expect(withGold.map(r => [r.name, r.gold, r.profitPerGold])).toEqual([
      ['Cheap', 1000, expect.closeTo(100)],
      ['Pricey', 4000, expect.closeTo(50)],
      ['Unknown', null, null]
    ])
  })

  it('sorts by gold cost and profit per gold, unknown last', () => {
    expect(sortArbitrageRows(withGold, 'gold').map(r => r.name)).toEqual(['Cheap', 'Pricey', 'Unknown'])
    expect(sortArbitrageRows(withGold, 'profitPerGold').map(r => r.name)).toEqual(['Cheap', 'Pricey', 'Unknown'])
    expect(sortArbitrageRows(withGold, 'profit').map(r => r.name)).toEqual(['Pricey', 'Cheap', 'Unknown'])
  })

  it('filters by the maximum gold fee', () => {
    expect(filterArbitrageGold(withGold, 0)).toHaveLength(3)
    expect(filterArbitrageGold(withGold, 2000).map(r => r.name)).toEqual(['Cheap'])
  })

  it('keeps maxGold in the URL query', () => {
    expect(parseArbitrageQuery({ maxGold: '5000', sort: 'profitPerGold' })).toMatchObject({ maxGold: 5000, sort: 'profitPerGold' })
    expect(arbitrageQuery({ ...ARBITRAGE_DEFAULTS, maxGold: 5000 })).toEqual({ maxGold: '5000' })
  })
})

describe('loops in whole units', () => {
  const rates = { window: { exaltedPerDivine: 300, chaosPerDivine: 20, exaltedPerChaos: 15 }, latest: null }
  const [pricey, unknown] = enrichArbitrageRows([
    row('Pricey', { via: 'divine', direct: 1200, indirect: 1740 }),
    row('Unknown', { via: 'divine', direct: 1200, indirect: 1740 })
  ], 5)

  it('plans every row for its own amount or for one example amount', () => {
    const [auto] = planArbitrageRows([pricey!], 'exalted', rates, null)
    expect(auto!.plan!.trades.map(trade => trade.get)).toEqual([4, 23, 6900])
    expect(auto).toMatchObject({ startAmount: 4800, resultFactor: 6900 / 4800 })
    expect(planTrades(auto!.unitSteps!, auto!.plan!).map(trade => [trade.from.amount, trade.to.amount])).toEqual([[4800, 4], [4, 23], [23, 6900]])
    const [fixed] = planArbitrageRows([pricey!], 'exalted', rates, 1500)
    expect(fixed).toMatchObject({ startAmount: 1200, resultFactor: 1500 / 1200 })
    expect(sortArbitrageRows([fixed!, auto!], 'profit')[0]).toBe(auto)
  })

  it('keeps the exact result for amounts that are too small and rows without rates', () => {
    const [small] = planArbitrageRows([pricey!], 'exalted', rates, 100)
    expect(small).toMatchObject({ plan: null, startAmount: 100, resultFactor: pricey!.cycleFactor })
    const [missing] = planArbitrageRows([unknown!], 'exalted', { window: null, latest: null }, null)
    expect(missing).toMatchObject({ plan: null, loopRates: null, unitSteps: null, resultFactor: unknown!.cycleFactor })
  })

  it('keeps the switches in the URL query', () => {
    expect(parseArbitrageQuery({ auto: '0', exact: '1' })).toMatchObject({ autoAmount: false, showExact: true })
    expect(arbitrageQuery({ ...ARBITRAGE_DEFAULTS, autoAmount: false, showExact: true })).toEqual({ auto: '0', exact: '1' })
  })
})
