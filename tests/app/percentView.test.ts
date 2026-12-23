import { describe, expect, it } from 'vitest'
import type { CurrencySeries } from '~~/shared/types/poe'
import { toPercentSeries } from '~/utils/percentView'
import { seriesForRange } from '~/utils/rates'

function series(patch: Partial<CurrencySeries>): CurrencySeries {
  return { id: 'x', name: 'X', type: 'Runes', primaryValue: 1, sparkline: [], history: [], volumeHistory: [], ...patch }
}

describe('toPercentSeries', () => {
  it('starts at the open of the first point and ends at the displayed change', () => {
    const source = series({ history: [{ t: 1, v: 11, o: 10, h: 12, l: 9, n: 2 }, { t: 2, v: 15 }] })
    const { history } = toPercentSeries(source)
    expect(history[0]).toMatchObject({ t: 1, n: 2 })
    expect(history[0]!.o).toBe(0)
    expect(history[0]!.v).toBeCloseTo(10)
    expect(history[0]!.h).toBeCloseTo(20)
    expect(history[0]!.l).toBeCloseTo(-10)
    expect(history[1]!.v).toBeCloseTo(seriesForRange(source).change!)
  })

  it('keeps gaps of the sparkline and uses its first value as base', () => {
    const source = series({ sparkline: [null, 2, null, 1, 3] })
    const { sparkline } = toPercentSeries(source)
    expect(sparkline).toEqual([null, 0, null, -50, 50])
    expect(sparkline.at(-1)).toBeCloseTo(seriesForRange({ ...source, external: true }).change!)
  })

  it('returns nothing to draw without a positive value', () => {
    expect(toPercentSeries(series({ sparkline: [null, 0], history: [{ t: 1, v: 0 }] }))).toMatchObject({ sparkline: [], history: [] })
  })
})
