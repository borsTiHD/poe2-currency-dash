import { describe, expect, it } from 'vitest'
import { priceConversion, resolveTradeCurrency } from '~~/shared/utils/priceOrigin'

const divine = { id: 'divine', primaryValue: 1 }
const exalted = { id: 'exalted', primaryValue: 0.004, tradeCurrency: 'divine' as const }
const chaos = { id: 'chaos', primaryValue: 0.04, tradeCurrency: 'divine' as const }
const rune = { id: 'rune', primaryValue: 0.2, tradeCurrency: 'chaos' as const, directRates: { divine: 0.25 } }

describe('resolveTradeCurrency', () => {
  it('prices Exalted and Chaos Orbs against Divine whatever they are traded for', () => {
    expect(resolveTradeCurrency('exalted', 'chaos')).toBe('divine')
    expect(resolveTradeCurrency('chaos', 'exalted')).toBe('divine')
    expect(resolveTradeCurrency('divine', 'exalted')).toBeUndefined()
    expect(resolveTradeCurrency('rune', 'chaos')).toBe('chaos')
  })

  it('stays unknown without a main currency', () => {
    expect(resolveTradeCurrency('rune', undefined)).toBeUndefined()
    expect(resolveTradeCurrency('rune', 'annul')).toBeUndefined()
  })
})

describe('priceConversion', () => {
  it('is null for prices straight from trades between the two', () => {
    expect(priceConversion(rune, chaos)).toBeNull()
    expect(priceConversion(chaos, rune)).toBeNull()
    expect(priceConversion(exalted, divine)).toBeNull()
    expect(priceConversion(divine, exalted)).toBeNull()
    expect(priceConversion(rune, rune)).toBeNull()
  })

  it('names the trade currency and the direct rate of converted prices', () => {
    expect(priceConversion(rune, divine)).toEqual({ tradeCurrency: 'chaos', rate: 0.2, directRate: 0.25 })
    expect(priceConversion(rune, exalted)).toEqual({ tradeCurrency: 'chaos', rate: 50, directRate: null })
  })

  it('converts between Exalted and Chaos', () => {
    expect(priceConversion(exalted, chaos)).toMatchObject({ tradeCurrency: 'divine' })
  })

  it('leaves the direct rate open when the source has none, or for a target that is no main currency', () => {
    expect(priceConversion({ ...rune, directRates: undefined }, divine)).toEqual({ tradeCurrency: 'chaos', rate: 0.2 })
    expect(priceConversion(rune, { id: 'annul', primaryValue: 0.1, tradeCurrency: 'chaos' })).toEqual({ tradeCurrency: 'chaos', rate: 2 })
  })

  it('knows Divine in an item that is traded for something else', () => {
    expect(priceConversion(divine, rune)).toEqual({ tradeCurrency: null, rate: 5 })
  })

  it('never marks prices of unknown origin', () => {
    const unique = { id: 'unique', primaryValue: 3 }
    expect(priceConversion(unique, exalted)).toBeNull()
    expect(priceConversion(divine, unique)).toBeNull()
  })
})
