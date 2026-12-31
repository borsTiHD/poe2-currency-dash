import { describe, expect, it } from 'vitest'
import type { ExchangeApiResponse } from '~~/shared/types/poe'
import {
  buildSeriesWithTargetSparkline,
  buildTargetOptionGroups,
  changeClass,
  computePercentChange,
  downsampleValues,
  formatChange,
  formatChartNumber,
  formatCompact,
  formatRate,
  formatRateDisplay,
  invertCurrencySeries,
  invertRateValue,
  rangeToMs,
  resolveLines,
  resolveTypicalCurrencyLines,
  seriesForRange,
  toTarget,
  usesExternalSparkline,
  type ResolvedLine
} from '~/utils/rates'

function line(overrides: Partial<ResolvedLine> = {}): ResolvedLine {
  return {
    id: 'divine',
    name: 'Divine Orb',
    type: 'Currency',
    primaryValue: 1,
    sparkline: [],
    ...overrides
  }
}

describe('rates math', () => {
  it('converts values through target primary value', () => {
    expect(toTarget(2, 0.5)).toBe(4)
    expect(toTarget(0.5, 2)).toBe(0.25)
    expect(toTarget(0, 1)).toBeNull()
    expect(toTarget(1, -1)).toBeNull()
    expect(toTarget(1, Number.NaN)).toBeNull()
  })

  it('formats values and changes', () => {
    expect(formatRate(1.234)).toBe('1.2')
    expect(formatRate(0.04)).toBe('0')
    expect(formatCompact(1500)).toBe('1.5k')
    expect(formatCompact(2_000_000)).toBe('2m')
    expect(formatChange(12.34)).toBe('+12.3%')
    expect(formatChange(-5)).toBe('-5.0%')
    expect(formatChange(undefined)).toBe('—')
  })

  it('inverts rate values safely', () => {
    expect(invertRateValue(2)).toBe(0.5)
    expect(invertRateValue(0)).toBeNull()
    expect(invertRateValue(-1)).toBeNull()
  })

  it('computes percent change from positive values', () => {
    expect(computePercentChange([100, null, 120])).toBeCloseTo(20)
    expect(computePercentChange([100])).toBeUndefined()
    expect(computePercentChange([0, 10])).toBeUndefined()
  })

  it('maps ranges to durations', () => {
    expect(rangeToMs('24h')).toBe(24 * 60 * 60 * 1000)
    expect(rangeToMs('90d')).toBe(90 * 24 * 60 * 60 * 1000)
    expect(rangeToMs('all')).toBeNull()
  })
})

describe('typical currencies', () => {
  it('resolves typical lines from core rates', () => {
    const data = {
      league: 'Test',
      type: 'Abyss',
      fetchedAt: 1,
      source: 'live',
      provider: 'poe.ninja',
      core: {
        items: [],
        primary: 'divine',
        rates: { exalted: 204, chaos: 28 }
      },
      lines: [],
      items: []
    } as ExchangeApiResponse
    const lines = resolveTypicalCurrencyLines(data)
    expect(lines.map(l => l.id)).toEqual(['divine', 'exalted', 'chaos'])
    expect(lines.find(l => l.id === 'divine')?.primaryValue).toBe(1)
    expect(lines.find(l => l.id === 'exalted')?.primaryValue).toBeCloseTo(1 / 204)
    expect(lines.find(l => l.id === 'chaos')?.primaryValue).toBeCloseTo(1 / 28)
    expect(lines.find(l => l.id === 'divine')?.name).toBe('Divine Orb')
  })

  it('returns empty lines without exchange data', () => {
    expect(resolveTypicalCurrencyLines(undefined)).toEqual([])
  })
})

describe('target option groups', () => {
  it('groups typical currencies first and deduplicates category items', () => {
    const typical = [
      line({ id: 'divine', name: 'Divine Orb' }),
      line({ id: 'exalted', name: 'Exalted Orb' })
    ]
    const category = [
      line({ id: 'divine', name: 'Divine Orb' }),
      line({ id: 'abyss-a', name: 'Zeta Bone' }),
      line({ id: 'abyss-b', name: 'Alpha Bone' })
    ]
    const groups = buildTargetOptionGroups({
      typicalLines: typical,
      categoryLines: category,
      categoryLabel: 'Abyss',
      typicalLabel: 'Typical currencies',
      categoryItemsLabel: 'Abyss items'
    })
    expect(groups).toHaveLength(2)
    expect(groups[0]?.[0]).toEqual({ type: 'label', label: 'Typical currencies' })
    expect(groups[0]?.slice(1).map(o => o.label)).toEqual(['Divine Orb', 'Exalted Orb'])
    expect(groups[1]?.[0]).toEqual({ type: 'label', label: 'Abyss items' })
    expect(groups[1]?.slice(1).map(o => o.label)).toEqual(['Alpha Bone', 'Zeta Bone'])
  })

  it('respects selectable filter and omits empty groups', () => {
    const groups = buildTargetOptionGroups({
      typicalLines: [line({ id: 'divine', name: 'Divine Orb' })],
      categoryLines: [line({ id: 'self', name: 'Self Item' })],
      categoryLabel: 'Weapons',
      isSelectable: l => l.id !== 'divine' && l.id !== 'self'
    })
    expect(groups).toEqual([])
  })
})

describe('provider sparklines in the trade currency', () => {
  const exchange = (type: 'Currency' | 'Runes', lines: ExchangeApiResponse['lines'], primary = 'divine'): ExchangeApiResponse => ({
    league: 'L',
    type,
    fetchedAt: 0,
    source: 'cache',
    provider: 'poe.ninja',
    sparklineWindowHours: 168,
    core: { primary, rates: { exalted: 200, chaos: 20 }, items: [] },
    items: [],
    lines
  })
  // Exalted halved against Divine, Divine rose 25% against Chaos (Chaos fell 20%).
  const currency = exchange('Currency', [
    { id: 'divine', primaryValue: 1, maxVolumeCurrency: 'chaos', sparkline: { totalChange: 25, data: [0, 25] } },
    { id: 'exalted', primaryValue: 0.005, maxVolumeCurrency: 'divine', sparkline: { totalChange: -50, data: [0, -50] } },
    { id: 'chaos', primaryValue: 0.05, maxVolumeCurrency: 'divine', sparkline: { totalChange: -20, data: [0, -20] } },
    { id: 'vaal', primaryValue: 0.01, maxVolumeCurrency: 'chaos', sparkline: { totalChange: 50, data: [0, 50] } }
  ])
  const runes = exchange('Runes', [
    { id: 'iron', primaryValue: 0.05, maxVolumeCurrency: 'exalted', sparkline: { totalChange: 50, data: [0, 50] } },
    { id: 'gap', primaryValue: 0.05, maxVolumeCurrency: 'exalted', sparkline: { totalChange: 50, data: [null, 50] } },
    { id: 'unique', primaryValue: 0.05, sparkline: { totalChange: 50, data: [0, 50] } }
  ])
  const byId = (lines: ResolvedLine[], id: string) => lines.find(item => item.id === id)!
  const change = (coin: ResolvedLine, target: ResolvedLine) => {
    const values = buildSeriesWithTargetSparkline(coin, target, [])!.sparkline as number[]
    return (values.at(-1)! / values[0]! - 1) * 100
  }

  it('converts currency lines to the reference currency', () => {
    const lines = resolveLines(currency)
    expect(byId(lines, 'divine').sparkline).toEqual([0, 0])
    expect(change(byId(lines, 'divine'), byId(lines, 'exalted'))).toBeCloseTo(100)
    expect(change(byId(lines, 'vaal'), byId(lines, 'chaos'))).toBeCloseTo(50)
    expect(change(byId(lines, 'vaal'), byId(lines, 'divine'))).toBeCloseTo(20)
  })

  it('uses the currency exchange for other categories', () => {
    const targets = resolveLines(currency)
    const lines = resolveLines(runes, currency)
    expect(change(byId(lines, 'iron'), byId(targets, 'exalted'))).toBeCloseTo(50)
    expect(change(byId(lines, 'iron'), byId(targets, 'divine'))).toBeCloseTo(-25)
    expect(byId(lines, 'gap').sparkline[0]).toBeNull()
    expect(byId(lines, 'unique').sparkline).toEqual([0, 50])
  })

  it('keeps the provider values without a matching currency exchange', () => {
    expect(byId(resolveLines(runes), 'iron').sparkline).toEqual([0, 50])
    expect(byId(resolveLines(runes, { ...currency, core: { ...currency.core, primary: 'exalted' } }), 'iron').sparkline).toEqual([0, 50])
  })

  it('does not loop when two currencies refer to each other', () => {
    const loop = exchange('Currency', [
      { id: 'exalted', primaryValue: 0.005, maxVolumeCurrency: 'chaos', sparkline: { totalChange: 10, data: [0, 10] } },
      { id: 'chaos', primaryValue: 0.05, maxVolumeCurrency: 'exalted', sparkline: { totalChange: -10, data: [0, -10] } }
    ])
    expect(resolveLines(loop).map(item => item.sparkline)).toEqual([[0, 10], [0, -10]])
  })
})

describe('history series', () => {
  it('builds cross-rate series, preserves OHLC history volumes and metadata', () => {
    const coin = line({
      id: 'coin',
      name: 'Coin',
      primaryValue: 2,
      baseType: 'Belt',
      listingCount: 7,
      sparkline: [0, 100],
      sparklineTotalChange: 100
    })
    const target = line({ id: 'target', name: 'Target', primaryValue: 0.5, sparkline: [] })
    const series = buildSeriesWithTargetSparkline(coin, target, [
      { t: 1000, v: 4, o: 3, h: 5, l: 2 },
      { t: 2000, v: -1 }
    ], [
      { t: 1000, v: 50 },
      { t: 2000, v: 0 }
    ])
    expect(series).not.toBeNull()
    expect(series?.primaryValue).toBe(4)
    expect(series?.baseType).toBe('Belt')
    expect(series?.listingCount).toBe(7)
    expect(series?.sparkline).toEqual([2, 4])
    expect(series?.history).toEqual([{ t: 1000, v: 4, o: 3, h: 5, l: 2 }])
    expect(series?.volumeHistory).toEqual([{ t: 1000, v: 50 }])
  })

  it('reconstructs cross-rate sparklines when coin and target both have percent sparklines', () => {
    const coin = line({ id: 'coin', primaryValue: 3, sparkline: [0, 20, 50], sparklineTotalChange: 50 })
    const target = line({ id: 'target', primaryValue: 1.5, sparkline: [0, -25, 50], sparklineTotalChange: 50 })
    const series = buildSeriesWithTargetSparkline(coin, target, undefined)
    expect(series?.primaryValue).toBe(2)
    const values = series?.sparkline ?? []
    expect(values).toHaveLength(3)
    expect(values[0]).toBeCloseTo(2)
    expect(values[1]).toBeCloseTo(2.4 / 0.75)
    expect(values[2]).toBeCloseTo(2)
  })

  it('uses the last sparkline point as total change when totalChange is missing', () => {
    const coin = line({ id: 'coin', primaryValue: 4, sparkline: [0, 100] })
    const target = line({ id: 'target', primaryValue: 1, sparkline: [] })
    expect(buildSeriesWithTargetSparkline(coin, target, undefined)?.sparkline).toEqual([2, 4])
  })

  it('keeps gaps for missing points and impossible percent changes', () => {
    const coin = line({ id: 'coin', primaryValue: 2, sparkline: [0, null, 10], sparklineTotalChange: 10 })
    const target = line({ id: 'target', primaryValue: 1, sparkline: [0, 0, 0], sparklineTotalChange: -100 })
    expect(buildSeriesWithTargetSparkline(coin, target, undefined)?.sparkline).toEqual([null, null, null])

    const longerTarget = line({ id: 'target', primaryValue: 1, sparkline: [0, 0, 0, 0], sparklineTotalChange: 0 })
    const series = buildSeriesWithTargetSparkline(coin, longerTarget, undefined)
    expect(series?.sparkline).toHaveLength(4)
    expect(series?.sparkline[1]).toBeNull()
    expect(series?.sparkline[3]).toBeNull()
  })

  it('returns null when the coin or target has no usable primary value', () => {
    expect(buildSeriesWithTargetSparkline(line({ primaryValue: 0 }), line(), undefined)).toBeNull()
    expect(buildSeriesWithTargetSparkline(line(), line({ primaryValue: Number.NaN }), undefined)).toBeNull()
  })

  it('inverts prices/OHLC and swaps high/low but keeps volume history unchanged', () => {
    const series = buildSeriesWithTargetSparkline(
      line({
        primaryValue: 2,
        sparkline: [0, 100],
        sparklineTotalChange: 100
      }),
      line({ primaryValue: 1 }),
      [
        { t: 1, v: 2, o: 1, h: 4, l: 0.5 },
        { t: 2, v: 4 }
      ],
      [{ t: 1, v: 100 }]
    )!
    const inverted = invertCurrencySeries(series)
    expect(inverted.primaryValue).toBe(0.5)
    expect(inverted.sparkline).toEqual([1, 0.5])
    expect(inverted.history[0]).toEqual({ t: 1, v: 0.5, o: 1, h: 2, l: 0.25 })
    expect(inverted.history[1]).toEqual({ t: 2, v: 0.25 })
    expect(inverted.volumeHistory).toEqual([{ t: 1, v: 100 }])
  })

  it('computes snapshot range change from first open to last close', () => {
    const series = buildSeriesWithTargetSparkline(
      line({ primaryValue: 1 }),
      line({ primaryValue: 1 }),
      [
        { t: 1, v: 105, o: 100, h: 110, l: 90 },
        { t: 2, v: 120, o: 110, h: 125, l: 100 }
      ]
    )!
    const mini = seriesForRange(series)
    expect(mini.sparkline).toEqual([105, 120])
    expect(mini.change).toBeCloseTo(20)
  })

  it('uses the provider trend only for 7d without own coverage, never for tracked items', () => {
    expect(usesExternalSparkline('7d', 'Currency', false)).toBe(true)
    expect(usesExternalSparkline('7d', 'Currency', true)).toBe(false)
    expect(usesExternalSparkline('7d', 'TrackedItems', false)).toBe(false)
    expect(usesExternalSparkline('30d', 'Currency', false)).toBe(false)
  })

  it('takes the change from the source the series was built for', () => {
    const build = (external: boolean) => buildSeriesWithTargetSparkline(
      line({ primaryValue: 1, sparkline: [0, 50] }),
      line({ primaryValue: 1 }),
      [{ t: 1, v: 100 }, { t: 2, v: 110 }],
      [],
      external
    )!
    expect(seriesForRange(build(false)).sparkline).toEqual([100, 110])
    expect(seriesForRange(build(false)).change).toBeCloseTo(10)
    expect(seriesForRange(build(true)).change).toBeCloseTo(50)
    expect(seriesForRange(invertCurrencySeries(build(true))).change).toBeCloseTo(-100 / 3)
  })

  it('falls back to close values for raw history without open', () => {
    const series = buildSeriesWithTargetSparkline(
      line({ primaryValue: 1 }),
      line({ primaryValue: 1 }),
      [{ t: 1, v: 100 }, { t: 2, v: 150 }]
    )!
    const mini = seriesForRange(series)
    expect(mini.change).toBeCloseTo(50)
  })
})

describe('small rate formatting', () => {
  it('shows <0.1 instead of 0 for positive rates', () => {
    expect(formatRateDisplay(0.004)).toBe('<0.1')
    expect(formatRateDisplay(0)).toBe('0')
    expect(formatRateDisplay(0.2)).toBe('0.2')
    expect(formatRateDisplay(1195.4)).toBe('1,195')
  })

  it('keeps two significant digits on chart numbers below 0.05', () => {
    expect(formatChartNumber(0.004018)).toBe('0.004')
    expect(formatChartNumber(0.0123)).toBe('0.012')
    expect(formatChartNumber(0.25)).toBe('0.3')
    expect(formatChartNumber(0)).toBe('0')
  })
})

describe('downsampleValues', () => {
  it('keeps short lists and thins long lists while keeping both ends', () => {
    expect(downsampleValues([1, 2, 3], 5)).toEqual([1, 2, 3])
    const values = Array.from({ length: 1000 }, (_, i) => i)
    const result = downsampleValues(values, 120)
    expect(result).toHaveLength(120)
    expect(result[0]).toBe(0)
    expect(result[119]).toBe(999)
  })
})

describe('changeClass', () => {
  it('is gray for everything shown as 0.0 %', () => {
    expect([0.05, 3].map(changeClass)).toEqual(['text-success', 'text-success'])
    expect([-0.05, -3].map(changeClass)).toEqual(['text-error', 'text-error'])
    expect([0, 0.049, -0.049, undefined, Number.NaN].map(changeClass)).toEqual(Array(5).fill('text-muted'))
  })
})
