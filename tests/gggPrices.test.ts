import { describe, expect, it } from 'vitest'
import { calculateGggPrices } from '~~/shared/utils/gggPrices'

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
