import { describe, expect, it } from 'vitest'
import {
  TYPICAL_CURRENCY_IDS,
  TYPICAL_CURRENCY_ID_SET,
  TYPICAL_CURRENCY_META,
  resolveTypicalCurrencyPrimaryValues
} from '~~/shared/utils/typicalCurrencies'

describe('typical currency reference values', () => {
  it('exposes the three typical currencies with metadata', () => {
    expect(TYPICAL_CURRENCY_IDS).toEqual(['divine', 'exalted', 'chaos'])
    expect(TYPICAL_CURRENCY_ID_SET.size).toBe(3)
    for (const id of TYPICAL_CURRENCY_IDS) {
      expect(TYPICAL_CURRENCY_META[id].name).toMatch(/Orb$/)
      expect(TYPICAL_CURRENCY_META[id].image).toMatch(/^https:\/\//)
    }
  })

  it('derives poe.ninja-style primary values (units per 1 primary)', () => {
    const values = resolveTypicalCurrencyPrimaryValues({
      primary: 'divine',
      rates: { exalted: 204, chaos: 28 }
    })
    expect(values.divine).toBe(1)
    expect(values.exalted).toBeCloseTo(1 / 204)
    expect(values.chaos).toBeCloseTo(1 / 28)
  })

  it('derives poe2scout-style primary values when primary is exalted', () => {
    const values = resolveTypicalCurrencyPrimaryValues({
      primary: 'exalted',
      rates: { divine: 0.0041666667, chaos: 0.112 }
    })
    expect(values.exalted).toBe(1)
    expect(values.divine).toBeCloseTo(240)
    expect(values.chaos).toBeCloseTo(1 / 0.112)
  })

  it('ignores missing or invalid rates', () => {
    const values = resolveTypicalCurrencyPrimaryValues({
      primary: 'divine',
      rates: { exalted: 0, chaos: -1 }
    })
    expect(values).toEqual({ divine: 1 })
  })
})
