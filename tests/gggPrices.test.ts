import { describe, expect, it } from 'vitest'
import { calculateGggPrices, calculateGggTradeRates, calculateRecentGggPrices } from '~~/shared/utils/gggPrices'

const DIVINE = 0
const EXALTED = 1
const CHAOS = 2
const ITEM = 3
const references = { divine: DIVINE, exalted: EXALTED, chaos: CHAOS }

function row(a: number, b: number, volA: number, volB: number): number[] {
  return [a, b, volA, volB, 1, 1, 1, 1, 0, 0, 0, 0]
}

const RATES = [row(DIVINE, EXALTED, 10, 3000), row(DIVINE, CHAOS, 100, 2500)]

describe('calculateGggPrices', () => {
  it('uses the pair with the most traded units, not the one with the highest value', () => {
    const prices = calculateGggPrices([[...RATES, row(ITEM, DIVINE, 10, 20), row(ITEM, CHAOS, 40, 400)]], references)
    expect(prices.get(ITEM)).toEqual({ price: 0.4, volume: 16 })
  })

  it('weights the hours by volume and averages the turnover per hour', () => {
    const prices = calculateGggPrices([
      [...RATES, row(ITEM, DIVINE, 1, 1)],
      [...RATES, row(DIVINE, ITEM, 12, 3)]
    ], references)
    expect(prices.get(ITEM)).toEqual({ price: 3.25, volume: 6.5 })
  })

  it('prices the main currencies directly against Divine', () => {
    const prices = calculateGggPrices([[...RATES, row(EXALTED, CHAOS, 9000, 900)]], references)
    expect(prices.get(DIVINE)).toEqual({ price: 1, volume: 100 })
    expect(prices.get(EXALTED)?.price).toBe(0.003333)
    expect(prices.get(CHAOS)?.price).toBe(0.04)
  })

  it('leaves out items without a convertible trade', () => {
    const prices = calculateGggPrices([[row(DIVINE, EXALTED, 10, 3000), row(ITEM, CHAOS, 40, 400), row(4, DIVINE, 0, 5), row(5, ITEM, 1, 1)]], references)
    expect([...prices.keys()].sort()).toEqual([DIVINE, EXALTED])
  })
})

describe('calculateRecentGggPrices', () => {
  it('uses the newest hour alone once enough was traded in it, with the volume of the whole window', () => {
    const hours = [
      [...RATES, row(ITEM, DIVINE, 10, 10)],
      [...RATES, row(ITEM, DIVINE, 10, 20)]
    ]
    expect(calculateRecentGggPrices(hours, references).get(ITEM)).toEqual({ price: 2, volume: 15 })
    expect(calculateGggPrices(hours, references).get(ITEM)).toEqual({ price: 1.5, volume: 15 })
  })

  it('looks back until enough was traded, at most over all hours', () => {
    const prices = calculateRecentGggPrices([
      [...RATES, row(ITEM, DIVINE, 10, 90), row(4, DIVINE, 1, 1)],
      [...RATES, row(ITEM, DIVINE, 10, 15)],
      [...RATES],
      [...RATES, row(ITEM, DIVINE, 10, 5), row(4, DIVINE, 1, 3)]
    ], references)
    expect(prices.get(ITEM)?.price).toBe(1)
    expect(prices.get(4)?.price).toBe(2)
  })

  it('keeps the main pair of the whole window and converts it with the newest rate of the partner', () => {
    const prices = calculateRecentGggPrices([
      [row(DIVINE, EXALTED, 100, 30000), row(DIVINE, CHAOS, 100, 2500), row(ITEM, CHAOS, 100, 1000)],
      [row(DIVINE, EXALTED, 100, 40000), row(DIVINE, CHAOS, 100, 2000), row(ITEM, CHAOS, 10, 100), row(ITEM, DIVINE, 20, 200)]
    ], references)
    expect(prices.get(EXALTED)?.price).toBe(0.0025)
    expect(prices.get(CHAOS)?.price).toBe(0.05)
    expect(prices.get(ITEM)?.price).toBe(0.5)
  })

  it('prices the same items as the fixed window', () => {
    const hours = [
      [...RATES, row(ITEM, CHAOS, 40, 400), row(5, ITEM, 1, 1)],
      [row(4, DIVINE, 0, 5), row(6, CHAOS, 1, 3)]
    ]
    expect([...calculateRecentGggPrices(hours, references).keys()]).toEqual([...calculateGggPrices(hours, references).keys()])
  })
})

describe('calculateGggTradeRates', () => {
  const rates = (hours: number[][][]) => calculateGggTradeRates(hours, references, calculateRecentGggPrices(hours, references))

  it('names the main pair and the rates of the other pairs with enough trades', () => {
    const result = rates([[...RATES, row(ITEM, CHAOS, 100, 1000), row(ITEM, DIVINE, 50, 25), row(ITEM, EXALTED, 1, 100)]])
    expect(result.get(ITEM)).toEqual({ partner: CHAOS, others: new Map([[DIVINE, 0.5]]) })
  })

  it('takes the direct rate from the newest hours like the price', () => {
    const result = rates([
      [...RATES, row(ITEM, CHAOS, 100, 1000), row(ITEM, DIVINE, 50, 100)],
      [...RATES, row(ITEM, CHAOS, 100, 1000), row(ITEM, DIVINE, 50, 25)]
    ])
    expect(result.get(ITEM)?.others.get(DIVINE)).toBe(0.5)
  })

  it('always uses Divine for the main currencies and has nothing for Divine itself', () => {
    const result = rates([[...RATES, row(EXALTED, CHAOS, 90000, 9000)]])
    expect(result.get(EXALTED)).toEqual({ partner: DIVINE, others: new Map([[CHAOS, 0.1]]) })
    expect(result.has(DIVINE)).toBe(false)
  })
})
