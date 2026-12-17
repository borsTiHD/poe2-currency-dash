import { describe, expect, it } from 'vitest'
import {
  inputText,
  normalizeTradeSearchForm,
  parseTradeSearchRouteQuery,
  tradeSearchOptionalNumber,
  tradeSearchToUrlQuery
} from '~/utils/tradeSearchForm'

describe('trade search form helpers', () => {
  it('coerces numeric number-input values to trimmed strings', () => {
    expect(inputText(82)).toBe('82')
    expect(inputText(0)).toBe('0')
    expect(inputText(' 20 ')).toBe('20')
    expect(inputText(Number.NaN)).toBe('')
    expect(inputText(null)).toBe('')
    expect(inputText(undefined)).toBe('')
  })

  it('normalizes mixed string/number form state without calling string methods on numbers', () => {
    const state = normalizeTradeSearchForm({
      league: ' Standard ',
      baseType: ' Heavy Belt ',
      name: undefined,
      rarity: 'any',
      minItemLevel: 82,
      minQuality: 20
    })
    expect(state).toEqual({
      league: 'Standard',
      baseType: 'Heavy Belt',
      name: '',
      rarity: 'any',
      minItemLevel: '82',
      minQuality: '20'
    })
    expect(tradeSearchToUrlQuery(state)).toEqual({
      league: 'Standard',
      baseType: 'Heavy Belt',
      rarity: 'any',
      minItemLevel: '82',
      minQuality: '20'
    })
  })

  it('parses route query values and omits defaults from URLs', () => {
    const parsed = parseTradeSearchRouteQuery({
      league: 'Standard',
      baseType: 'Heavy Belt',
      rarity: 'normal',
      minItemLevel: '82',
      minQuality: '0'
    })
    expect(parsed).toEqual({
      league: 'Standard',
      baseType: 'Heavy Belt',
      name: '',
      rarity: 'normal',
      minItemLevel: '82',
      minQuality: '0'
    })
    expect(tradeSearchToUrlQuery(parsed)).toEqual({
      league: 'Standard',
      baseType: 'Heavy Belt',
      minItemLevel: '82',
      minQuality: '0'
    })
  })

  it('returns optional numbers for numeric and string values', () => {
    expect(tradeSearchOptionalNumber(82)).toBe(82)
    expect(tradeSearchOptionalNumber(' 20 ')).toBe(20)
    expect(tradeSearchOptionalNumber('')).toBeUndefined()
    expect(tradeSearchOptionalNumber(undefined)).toBeUndefined()
    expect(tradeSearchOptionalNumber('abc')).toBeUndefined()
  })
})
