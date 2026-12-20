import { describe, expect, it } from 'vitest'
import type { GggArbitrageRow } from '~~/shared/types/poe'
import { filterArbitrageRows, medianOf, sortArbitrageRows, withRouteExcess } from '~/utils/arbitrage'

function row(name: string, extra: Partial<GggArbitrageRow> = {}): GggArbitrageRow {
  return {
    metadataId: name, name, via: 'divine', direct: 10, indirect: 10, deviation: 0,
    volumeDirectEx: 1000, volumeLegEx: 1000, spanDirect: 1, spanLeg: 1, streak: 0, ...extra
  }
}

const rows = [
  row('A', { deviation: -20 }),
  row('B', { deviation: -10, volumeLegEx: 100 }),
  row('C', { deviation: 10, spanDirect: 4 }),
  row('D', { via: 'chaos', deviation: -5, direct: 0.5, spanLeg: null })
]

describe('arbitrage helpers', () => {
  it('filters by detour, search, volume, price and ratio span', () => {
    const base = { query: '', route: 'all' as const, minVolumeEx: 0, minPriceEx: 0, maxSpan: 0 }
    expect(filterArbitrageRows(rows, base)).toHaveLength(4)
    expect(filterArbitrageRows(rows, { ...base, route: 'chaos' }).map(r => r.name)).toEqual(['D'])
    expect(filterArbitrageRows(rows, { ...base, query: 'c' }).map(r => r.name)).toEqual(['C'])
    expect(filterArbitrageRows(rows, { ...base, minVolumeEx: 500 }).map(r => r.name)).toEqual(['A', 'C', 'D'])
    expect(filterArbitrageRows(rows, { ...base, minPriceEx: 1 }).map(r => r.name)).toEqual(['A', 'B', 'C'])
    expect(filterArbitrageRows(rows, { ...base, maxSpan: 1.5 }).map(r => r.name)).toEqual(['A', 'B'])
  })

  it('subtracts the median of each detour and sorts by the excess', () => {
    expect(medianOf([3, 1, 2])).toBe(2)
    expect(medianOf([])).toBeNull()
    const excess = withRouteExcess(rows)
    expect(excess.map(r => r.excess)).toEqual([-10, 0, 20, 0])
    expect(sortArbitrageRows(excess, 'excess').map(r => r.name)).toEqual(['C', 'A', 'B', 'D'])
    expect(sortArbitrageRows(excess, 'volume')[3]!.name).toBe('B')
  })
})
