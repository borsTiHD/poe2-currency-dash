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
})
