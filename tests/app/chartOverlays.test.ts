import { describe, expect, it } from 'vitest'
import { drawCandles, drawRangeBands, missingBands } from '~/utils/chartOverlays'

const bucket = (start: number) => ({ start, end: start + 10, center: start + 5 })
const buckets = [0, 10, 20, 30, 40].map(bucket)

/** One pixel per unit, notes every filled or framed rectangle. */
function fakeChart() {
  const rects: Array<{ kind: 'fill' | 'stroke', style: unknown, alpha: number, rect: number[] }> = []
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    globalAlpha: 1,
    fillRect: (...rect: number[]) => rects.push({ kind: 'fill', style: ctx.fillStyle, alpha: ctx.globalAlpha, rect }),
    strokeRect: (...rect: number[]) => rects.push({ kind: 'stroke', style: ctx.strokeStyle, alpha: ctx.globalAlpha, rect }),
    ...Object.fromEntries(['save', 'restore', 'beginPath', 'rect', 'clip', 'setLineDash', 'moveTo', 'lineTo', 'stroke'].map(name => [name, () => {}]))
  }
  const scale = { getPixelForValue: (value: number) => value }
  const chart = { ctx, chartArea: { left: 0, right: 50, top: 0, bottom: 100 }, scales: { x: scale, y: scale } }
  return { chart: chart as unknown as Parameters<typeof drawCandles>[0], rects }
}

describe('missingBands', () => {
  it('joins empty intervals and tells the time before the first value apart', () => {
    const filled = new Set([10, 40])
    expect(missingBands(buckets, ({ start }) => filled.has(start))).toEqual([
      { from: 0, to: 10, leading: true },
      { from: 20, to: 40, leading: false }
    ])
  })

  it('reaches the end and is empty without gaps', () => {
    expect(missingBands(buckets, ({ start }) => start < 30)).toEqual([{ from: 30, to: 50, leading: false }])
    expect(missingBands(buckets, () => false)).toEqual([{ from: 0, to: 50, leading: true }])
    expect(missingBands(buckets, () => true)).toEqual([])
    expect(missingBands([], () => false)).toEqual([])
  })
})

describe('drawCandles', () => {
  const coverage = { snapshots: 1, expected: 4, partial: false, forming: false }
  const draw = (candle: { o: number, c: number }, state: Partial<typeof coverage>) => {
    const { chart, rects } = fakeChart()
    drawCandles(chart, [bucket(0)], {
      up: 'up',
      down: 'down',
      hollow: 'hollow',
      candlesAt: () => [{ candle: { t: 0, h: 50, l: 5, ...candle }, coverage: { ...coverage, ...state } }, { candle: undefined, coverage: null }]
    })
    return rects
  }

  it('fills rising and falling candles in their color', () => {
    expect(draw({ o: 10, c: 30 }, {})).toEqual([{ kind: 'fill', style: 'up', alpha: 1, rect: [1.5, 10, 7, 20] }])
    expect(draw({ o: 30, c: 10 }, {})).toEqual([{ kind: 'fill', style: 'down', alpha: 1, rect: [1.5, 10, 7, 20] }])
  })

  it('fades candles with few snapshots and leaves running ones hollow', () => {
    expect(draw({ o: 10, c: 30 }, { partial: true })[0]).toMatchObject({ alpha: 0.4 })
    expect(draw({ o: 10, c: 30 }, { forming: true }).map(({ kind, style }) => [kind, style])).toEqual([['fill', 'hollow'], ['stroke', 'up']])
  })
})

describe('drawRangeBands', () => {
  it('draws only real ranges, below zero only in the percent view', () => {
    const points = new Map([[0, { t: 0, v: 5, h: 8, l: 2 }], [10, { t: 10, v: 5 }], [20, { t: 20, v: 1, h: 3, l: -2 }], [30, { t: 30, v: 1, h: 1, l: 1 }]])
    const prices = fakeChart()
    drawRangeBands(prices.chart, buckets, [{ color: 'c', points }], { allowNegative: false })
    expect(prices.rects.map(({ rect }) => rect)).toEqual([[0.5, 8, 9, -6]])
    const percent = fakeChart()
    drawRangeBands(percent.chart, buckets, [{ color: 'c', points }], { allowNegative: true })
    expect(percent.rects).toHaveLength(2)
  })
})
