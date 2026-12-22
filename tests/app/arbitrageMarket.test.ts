import { describe, expect, it } from 'vitest'
import type { GggArbitrageLeg, GggArbitrageRow } from '~~/shared/types/poe'
import { arbitrageLoopSteps, enrichArbitrageRows } from '~/utils/arbitrage'
import { arbitrageTrades } from '~/utils/arbitragePlan'
import { arbitrageIssues, arbitrageStepMarkets, countArbitrageIssues } from '~/utils/arbitrageMarket'

function leg(extra: Partial<GggArbitrageLeg> = {}): GggArbitrageLeg {
  return { units: 300, hours: 24, itemStock: [50, 80], currencyStock: [1000, 2000], rateChange: 5, ...extra }
}

function row(direct: number, indirect: number, legs: Partial<GggArbitrageRow['legs']> = {}): GggArbitrageRow {
  return {
    metadataId: 'x',
    name: 'X',
    via: 'divine',
    direct,
    indirect,
    deviation: 0,
    history: [0],
    volumeDirect: 3000,
    volumeLeg: 6000,
    latest: null,
    legs: { direct: leg(), detour: leg(), ...legs },
    spanDirect: 1,
    spanLeg: 1
  }
}

const LIMITS = { minUnits: 3, minHours: 12 }

describe('arbitrageIssues', () => {
  it('accepts a regularly traded loop', () => {
    expect(arbitrageIssues(row(8, 6), LIMITS, 24)).toEqual([])
  })

  it('needs items on offer only where the loop buys and bids only where it sells', () => {
    const empty = leg({ itemStock: [0, 0] })
    expect(arbitrageIssues(row(6, 8, { direct: empty }), LIMITS, 24)).toEqual(['noSupply'])
    expect(arbitrageIssues(row(8, 6, { direct: empty }), LIMITS, 24)).toEqual([])
    const noBids = leg({ currencyStock: [0, 40] })
    expect(arbitrageIssues(row(8, 6, { direct: noBids }), LIMITS, 24)).toEqual(['noBuyers'])
    expect(arbitrageIssues(row(6, 8, { direct: noBids }), LIMITS, 24)).toEqual([])
    expect(arbitrageIssues(row(6, 8, { direct: leg({ itemStock: null }) }), LIMITS, 24)).toEqual([])
  })

  it('flags single sales, rarely traded ways and rate jumps in both directions', () => {
    expect(arbitrageIssues(row(8, 6, { detour: leg({ units: 1, hours: 2 }) }), LIMITS, 24)).toEqual(['fewTrades', 'rareTrades'])
    expect(arbitrageIssues(row(8, 6, { detour: leg({ rateChange: 60 }) }), LIMITS, 24)).toEqual(['rateJump'])
    expect(arbitrageIssues(row(8, 6, { detour: leg({ rateChange: -40 }) }), LIMITS, 24)).toEqual(['rateJump'])
    expect(arbitrageIssues(row(8, 6, { detour: leg({ rateChange: null }) }), LIMITS, 24)).toEqual([])
    expect(arbitrageIssues(row(8, 6, { detour: leg({ units: 1, hours: 2 }) }), { minUnits: 0, minHours: 0 }, 24)).toEqual([])
  })

  it('scales the trading hours right after a league start', () => {
    const young = { direct: leg({ hours: 4 }), detour: leg({ hours: 4 }) }
    expect(arbitrageIssues(row(8, 6, young), LIMITS, 6)).toEqual([])
    expect(arbitrageIssues(row(8, 6, young), LIMITS, 24)).toEqual(['rareTrades'])
  })

  it('counts the reasons in a fixed order', () => {
    expect(countArbitrageIssues([['rareTrades'], ['noSupply', 'rareTrades'], []])).toEqual([{ issue: 'noSupply', count: 1 }, { issue: 'rareTrades', count: 2 }])
  })
})

describe('arbitrageStepMarkets', () => {
  const rates = { exaltedPerDivine: 300, chaosPerDivine: 20, exaltedPerChaos: 16 }
  const data = { windowHours: 3 as const, mainLegs: { divine: leg({ units: 3000, itemStock: [900, 1000] }) } }

  function markets(source: GggArbitrageRow, amount: number) {
    const [enriched] = enrichArbitrageRows([source], 5)
    const steps = arbitrageLoopSteps(enriched!, 'exalted', { window: rates, latest: null }, amount)!
    return arbitrageStepMarkets(enriched!, arbitrageTrades(steps), 'exalted', data, 300)
  }

  it('matches every step with the way it uses', () => {
    const result = markets(row(8, 6, { direct: leg({ units: 600 }) }), 300)
    expect(result.map(entry => entry.kind)).toEqual(['exchange', 'buy', 'sell'])
    expect(result.map(entry => entry.unitsPerHour)).toEqual([1000, 100, 200])
    expect(result.map(entry => entry.share)).toEqual([0.001, 0.5, 0.25])
    expect(result.map(entry => entry.basePerHour)).toEqual([300000, 2000, 1000])
    expect(result.map(entry => entry.stock)).toEqual([[900, 1000], [50, 80], [1000, 2000]])
    expect(result.map(entry => entry.level)).toEqual([3, 2, 2])
  })

  it('uses the base side of the main market when the loop ends with the exchange', () => {
    const result = markets(row(6, 8), 300)
    expect(result.map(entry => entry.kind)).toEqual(['buy', 'sell', 'exchange'])
    expect(result[2]!.stock).toEqual([1000, 2000])
    expect(result[2]!.share).toBeCloseTo(4 / 3 / 1000)
  })

  it('rates missing supply and amounts above the usual trades', () => {
    expect(markets(row(8, 6), 600)[1]!.level).toBe(0)
    expect(markets(row(8, 6, { detour: leg({ itemStock: [10, 80] }) }), 90)[1]!.level).toBe(1)
    expect(markets(row(8, 6, { detour: leg({ units: 0 }) }), 90)[1]).toMatchObject({ level: 0, share: null })
  })

  it('rates a missing main currency market as no trades', () => {
    const [enriched] = enrichArbitrageRows([row(8, 6)], 5)
    const steps = arbitrageLoopSteps(enriched!, 'exalted', { window: rates, latest: null }, 300)!
    const result = arbitrageStepMarkets(enriched!, arbitrageTrades(steps), 'exalted', { windowHours: 3, mainLegs: {} }, 300)
    expect(result).toHaveLength(3)
    expect(result[0]).toMatchObject({ level: 0, share: null, stock: null })
  })
})
