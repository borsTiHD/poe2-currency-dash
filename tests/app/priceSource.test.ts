import { describe, expect, it } from 'vitest'
import { isGggPriceSource, priceSourceName, pricesAsOf } from '~/utils/priceSource'

const provider = { provider: 'poe.ninja' as const, fetchedAt: 200 }

describe('price source', () => {
  it('names GGG only for prices calculated from the exchange hours', () => {
    expect(priceSourceName(undefined, 'poe.ninja')).toBe('poe.ninja')
    expect(priceSourceName(provider, 'poe2scout')).toBe('poe.ninja')
    expect(isGggPriceSource(priceSourceName({ ...provider, priceSource: 'ggg' }, 'poe.ninja'))).toBe(true)
    expect(isGggPriceSource('poe.ninja')).toBe(false)
  })

  it('uses the end of the newest hour as price time', () => {
    expect(pricesAsOf(provider)).toBe(200)
    expect(pricesAsOf({ ...provider, priceSource: 'ggg', pricesUntil: 100 })).toBe(100)
  })
})
