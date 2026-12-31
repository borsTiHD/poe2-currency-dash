import { describe, expect, it } from 'vitest'
import {
  LOOP_PLAN_TOLERANCE,
  autoLoopPlan,
  changeLoop,
  customLoopRates,
  loopPlanFor,
  loopPlanLoss,
  nextLoopPlan,
  resolveLoop,
  rowTrades,
  shownLoop,
  tradesForGold,
  tradesGold,
  wholeLoopPlan
} from '~/utils/arbitragePlan'
import type { ArbitrageLoopRow, LoopRates } from '~/utils/arbitragePlan'

/** 1,200 exalted buy 1 rune, which sells for 5.8 divine of 308 exalted each. */
const RUNE: LoopRates = [1 / 1200, 5.8, 308]
/** Cheap items: about 8.7 of them make one divine. */
const CATALYST: LoopRates = [1 / 31, 1 / 8.68, 308]

/** Deterministic pseudo random rates over many orders of magnitude. */
function randomRates(count: number): LoopRates[] {
  let seed = 7
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  return Array.from({ length: count }, () => {
    const first = 10 ** (next() * 7 - 4)
    const second = 10 ** (next() * 6 - 3)
    return [first, second, (0.9 + next() * 0.7) / (first * second)]
  })
}

describe('wholeLoopPlan', () => {
  it('rounds every trade down and names what is lost', () => {
    const plan = wholeLoopPlan(RUNE, 1200)!
    expect(plan.trades.map(trade => [trade.give, trade.get])).toEqual([[1200, 1], [1, 5], [5, 1540]])
    expect(plan.trades[1].exact).toBeCloseTo(5.8)
    expect(plan.gain).toBeCloseTo(1540 / 1200 - 1)
    expect(plan.exactGain).toBeCloseTo(5.8 * 308 / 1200 - 1)
    expect(plan.restValue).toBe(0)
  })

  it('only pays what the result needs', () => {
    expect(wholeLoopPlan(RUNE, 2399)!.start).toBe(1200)
    expect(wholeLoopPlan(CATALYST, 400)).toMatchObject({ start: 279, end: 308 })
  })

  it('refuses amounts that do not reach a whole unit', () => {
    expect(wholeLoopPlan(RUNE, 1199)).toBeNull()
    expect(wholeLoopPlan(CATALYST, 270)).toBeNull()
    expect(wholeLoopPlan(RUNE, 0)).toBeNull()
    expect(wholeLoopPlan([0, 1, 1], 100)).toBeNull()
  })

  it('keeps units the next trade does not need as a rest', () => {
    const plan = wholeLoopPlan([16.3, 1 / 12, 1.2], 1)!
    expect(plan.trades[0]).toMatchObject({ give: 1, get: 16, rest: 4 })
    expect(plan.trades[1]).toMatchObject({ give: 12, get: 1, rest: 0 })
    expect(plan.restValue).toBeCloseTo(4 / 16.3)
  })

  it('never beats the exact result, never trades above the rate and is stable for its own start', () => {
    for (const rates of randomRates(300)) {
      const plan = autoLoopPlan(rates)
      if (!plan) continue
      expect(plan.gain).toBeLessThanOrEqual(plan.exactGain + 1e-6)
      for (const trade of plan.trades) {
        expect(Number.isInteger(trade.give) && Number.isInteger(trade.get)).toBe(true)
        expect(trade.get).toBeLessThanOrEqual(trade.exact * (1 + 1e-9) + 1e-6)
        expect(trade.rest).toBeGreaterThanOrEqual(0)
      }
      expect(plan.trades[1].give + plan.trades[0].rest).toBe(plan.trades[0].get)
      expect(plan.trades[2].give + plan.trades[1].rest).toBe(plan.trades[1].get)
      expect(wholeLoopPlan(rates, plan.start)).toEqual(plan)
    }
  })
})

describe('autoLoopPlan', () => {
  it('takes the smallest amount that loses little to whole units', () => {
    const rune = autoLoopPlan(RUNE)!
    expect(rune.trades.map(trade => trade.get)).toEqual([4, 23, 7084])
    expect(loopPlanLoss(rune)).toBeLessThanOrEqual(LOOP_PLAN_TOLERANCE)
    const smaller = Array.from({ length: rune.start - 1 }, (_, index) => wholeLoopPlan(RUNE, index + 1)).filter(plan => plan !== null)
    expect(smaller.every(plan => loopPlanLoss(plan) > LOOP_PLAN_TOLERANCE)).toBe(true)
  })

  it('falls back to the best amount within the search limit', () => {
    const rates: LoopRates = [1, 1, 1.049]
    const plan = autoLoopPlan(rates)!
    expect(plan.start).toBeLessThanOrEqual(20)
    expect(loopPlanLoss(plan)).toBeGreaterThan(LOOP_PLAN_TOLERANCE)
    expect(autoLoopPlan([Number.NaN, 1, 1])).toBeNull()
  })
})

describe('changing the amount', () => {
  it('uses the smallest plan when the typed amount is too small', () => {
    expect(loopPlanFor(RUNE, 100)!.start).toBe(1200)
    expect(loopPlanFor(RUNE, 5000)!.start).toBe(4800)
  })

  it('steps to the next fitting amounts and back', () => {
    const auto = autoLoopPlan(RUNE)!
    const larger = nextLoopPlan(RUNE, auto.start, 1)!
    expect(larger.start).toBeGreaterThan(auto.start)
    expect(loopPlanLoss(larger)).toBeLessThanOrEqual(LOOP_PLAN_TOLERANCE)
    expect(nextLoopPlan(RUNE, larger.start, -1)!.start).toBe(auto.start)
    const smaller = nextLoopPlan(RUNE, auto.start, -1)!
    expect(smaller.start).toBeLessThan(auto.start)
    let last = smaller
    for (let next = nextLoopPlan(RUNE, last.start, -1); next; next = nextLoopPlan(RUNE, last.start, -1)) last = next
    expect(last.start).toBe(1200)
  })

  it('replaces only the rates a visitor entered', () => {
    expect(customLoopRates(RUNE, { amount: null, rates: [null, 6, null] })).toEqual([1 / 1200, 6, 308])
    expect(customLoopRates(RUNE, undefined)).toBe(RUNE)
  })
  it('resolves a loop for the automatic, one example and a changed amount', () => {
    const auto = autoLoopPlan(RUNE)!
    expect(resolveLoop(RUNE, undefined, null)).toEqual({ rates: RUNE, plan: auto, detail: auto })
    expect(resolveLoop(RUNE, undefined, 100)).toEqual({ rates: RUNE, plan: null, detail: auto })
    expect(resolveLoop(RUNE, { amount: 100, rates: [null, null, null] }, null).plan!.start).toBe(1200)
    const own = resolveLoop(RUNE, { amount: null, rates: [null, 6, null] }, 100)
    expect(own.rates[1]).toBe(6)
    expect(own.plan).toEqual(own.detail)
    expect(own.plan!.trades[1]).toMatchObject({ give: 1, get: 6 })
  })

  it('drops a change that no longer differs', () => {
    const change = changeLoop(undefined, { amount: 5 })
    expect(change).toEqual({ amount: 5, rates: [null, null, null] })
    expect(changeLoop(change!, { rates: [null, 2, null] })).toEqual({ amount: 5, rates: [null, 2, null] })
    expect(changeLoop(change!, { amount: null })).toBeNull()
  })
})

describe('shownLoop', () => {
  const auto = autoLoopPlan(RUNE)!
  const row = {
    name: 'Not a known item',
    unitSteps: [
      { kind: 'currency', currency: 'exalted', amount: 1 },
      { kind: 'item', amount: RUNE[0] },
      { kind: 'currency', currency: 'divine', amount: RUNE[0] * RUNE[1] },
      { kind: 'currency', currency: 'exalted', amount: RUNE[0] * RUNE[1] * RUNE[2] }
    ],
    loopRates: RUNE,
    plan: auto,
    startAmount: 100,
    cycleFactor: 1.5,
    gold: 7,
    profitPerGold: 3
  } as unknown as ArbitrageLoopRow

  it('shows whole units with a plan and fractions without one', () => {
    expect(rowTrades(row, auto).map(({ from, to }) => [from.amount, to.amount])).toEqual(auto.trades.map(trade => [trade.give, trade.get]))
    expect(rowTrades(row, null)[0]).toMatchObject({ from: { amount: 100 }, to: { amount: expect.closeTo(100 / 1200) } })
    expect(rowTrades({ unitSteps: null, startAmount: 1 }, null)).toEqual([])
  })

  it('takes the values of the row while nothing is changed', () => {
    const loop = shownLoop(row, undefined, null)
    expect(loop).toMatchObject({ plan: auto, detail: auto, start: auto.start, factor: auto.end / auto.start, gold: 7, profitPerGold: 3 })
    expect(loop.exactFactor).toBeCloseTo(RUNE[0] * RUNE[1] * RUNE[2])
  })

  it('falls back to fractions when the example amount is too small', () => {
    expect(shownLoop(row, undefined, 100)).toMatchObject({ plan: null, detail: auto, start: 100, factor: 1.5, exactFactor: 1.5 })
  })

  it('calculates a changed loop again, with an unknown fee instead of the one of the row', () => {
    const loop = shownLoop(row, { amount: 1200, rates: [null, null, null] }, null)
    expect(loop.start).toBe(1200)
    expect(loop.gold).toBe(tradesGold(row.name, loop.trades))
    expect(loop.gold).not.toBe(7)
  })

  it('names the item and the full currency names for the gold fee', () => {
    expect(tradesForGold('Rune', rowTrades(row, auto)).map(({ give, get }) => [give.name, get.name])).toEqual([
      ['Exalted Orb', 'Rune'],
      ['Rune', 'Divine Orb'],
      ['Divine Orb', 'Exalted Orb']
    ])
    expect(tradesGold('Rune', [])).toBeNull()
  })
})
