import { describe, expect, it } from 'vitest'
import { currencyDetailLink } from '~/utils/routes'

describe('currencyDetailLink', () => {
  it('builds an encoded detail link with only provided query values', () => {
    expect(currencyDetailLink('divine', {
      league: 'Standard',
      type: 'Currency',
      target: 'exalted',
      range: '7d'
    })).toEqual({
      path: '/currency/divine',
      query: {
        league: 'Standard',
        type: 'Currency',
        target: 'exalted',
        range: '7d'
      }
    })
    expect(currencyDetailLink('a/b', { type: 'TrackedItems' })).toEqual({
      path: '/currency/a%2Fb',
      query: { type: 'TrackedItems' }
    })
  })

  it('adds the inverted direction and its target amount', () => {
    expect(currencyDetailLink('divine', { target: 'exalted', invert: true, amount: 4 }).query).toEqual({ target: 'exalted', invert: '1', amount: '4' })
    expect(currencyDetailLink('divine', { target: 'exalted', invert: true, amount: 1 }).query).toEqual({ target: 'exalted', invert: '1' })
    expect(currencyDetailLink('divine', { target: 'exalted', invert: false, amount: 4 }).query).toEqual({ target: 'exalted' })
  })
})
