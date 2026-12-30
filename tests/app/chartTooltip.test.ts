import { describe, expect, it } from 'vitest'
import { aggregateToInterval } from '~/utils/chartInterval'
import {
  MAX_TOOLTIP_ROWS,
  hasPriceRange,
  mergeTooltipNotes,
  placeTooltip,
  shortNameList,
  tooltipRowWindow
} from '~/utils/chartTooltip'
import { formatChartNumber } from '~/utils/rates'

const hour = (h: number) => new Date(2026, 0, 5, h).getTime()

describe('hasPriceRange', () => {
  it('is false for an interval with a single snapshot', () => {
    const [point] = aggregateToInterval([{ t: hour(1), v: 10 }], '1h')
    expect(point).toMatchObject({ o: 10, h: 10, l: 10, v: 10, n: 1 })
    expect(hasPriceRange(point, formatChartNumber)).toBe(false)
    expect(hasPriceRange({ t: 1, v: 11, o: 10, h: 11, l: 10 }, formatChartNumber)).toBe(false)
  })

  it('is false when all values are the same, also only after rounding', () => {
    const [same] = aggregateToInterval([{ t: hour(0), v: 10 }, { t: hour(1), v: 10 }], '4h')
    expect(hasPriceRange(same, formatChartNumber)).toBe(false)
    const [rounded] = aggregateToInterval([{ t: hour(0), v: 10.01 }, { t: hour(1), v: 10.02 }], '4h')
    expect(hasPriceRange(rounded, formatChartNumber)).toBe(false)
  })

  it('is true when the snapshots differ, also when open and close are the same', () => {
    const [point] = aggregateToInterval([{ t: hour(0), v: 10 }, { t: hour(1), v: 12 }, { t: hour(2), v: 10 }], '4h')
    expect(hasPriceRange(point, formatChartNumber)).toBe(true)
    const [small] = aggregateToInterval([{ t: hour(0), v: 0.0011 }, { t: hour(1), v: 0.0012 }], '4h')
    expect(hasPriceRange(small, formatChartNumber)).toBe(true)
  })

  it('is false without a point or without range values', () => {
    expect(hasPriceRange(undefined, formatChartNumber)).toBe(false)
    expect(hasPriceRange({ t: 1, v: 10, n: 3 }, formatChartNumber)).toBe(false)
  })
})

describe('tooltipRowWindow', () => {
  it('shows short lists completely', () => {
    expect(tooltipRowWindow(MAX_TOOLTIP_ROWS, 3)).toEqual({ start: 0, end: MAX_TOOLTIP_ROWS })
  })

  it('cuts long lists around the focused row', () => {
    expect(tooltipRowWindow(50, 0, 10)).toEqual({ start: 0, end: 10 })
    expect(tooltipRowWindow(50, 20, 10)).toEqual({ start: 15, end: 25 })
    expect(tooltipRowWindow(50, 49, 10)).toEqual({ start: 40, end: 50 })
    expect(tooltipRowWindow(50, -1, 10)).toEqual({ start: 0, end: 10 })
  })
})

describe('mergeTooltipNotes', () => {
  it('keeps one note per kind and names no series when it is about all', () => {
    const notes = [{ kind: 'forming' as const, count: 1, total: 4 }]
    expect(mergeTooltipNotes([{ name: 'A', notes }, { name: 'B', notes }])).toEqual([
      { kind: 'forming', count: '1', total: '4', names: [] }
    ])
  })

  it('names the series it is about and joins different numbers', () => {
    expect(mergeTooltipNotes([
      { name: 'A', notes: [{ kind: 'calculated', count: 1, total: 6 }, { kind: 'partial', count: 2, total: 6 }] },
      { name: 'B', notes: [{ kind: 'partial', count: 3, total: 6 }] },
      { name: 'C', notes: [] }
    ])).toEqual([
      { kind: 'partial', count: '2–3', total: '6', names: ['A', 'B'] },
      { kind: 'calculated', count: '1', total: '6', names: ['A'] }
    ])
  })

  it('shortens long name lists', () => {
    expect(shortNameList(['A', 'B'])).toBe('A, B')
    expect(shortNameList(['A', 'B', 'C', 'D'])).toBe('A, B +2')
  })
})

describe('placeTooltip', () => {
  const area = { width: 800, height: 400 }
  const visible = { top: -200, bottom: 600 }
  const box = { width: 200, height: 100 }

  it('sits on the right of the point and moves to the left at the edge', () => {
    expect(placeTooltip({ anchor: { x: 100, y: 200 }, box, area, visible })).toEqual({ left: 114, top: 150 })
    expect(placeTooltip({ anchor: { x: 700, y: 200 }, box, area, visible })).toEqual({ left: 486, top: 150 })
  })

  it('stays inside a narrow chart, away from the point', () => {
    const narrow = { width: 300, height: 320 }
    const wide = { width: 260, height: 120 }
    expect(placeTooltip({ anchor: { x: 20, y: 40 }, box: wide, area: narrow, visible })).toEqual({ left: 34, top: 0 })
    for (const x of [60, 150, 240]) {
      const { left } = placeTooltip({ anchor: { x, y: 40 }, box: wide, area: narrow, visible })
      expect(left).toBeGreaterThanOrEqual(0)
      expect(left + wide.width).toBeLessThanOrEqual(narrow.width)
    }
    expect(placeTooltip({ anchor: { x: 150, y: 40 }, box: wide, area: narrow, visible }).top).toBe(200)
    expect(placeTooltip({ anchor: { x: 150, y: 300 }, box: wide, area: narrow, visible }).top).toBe(0)
  })

  it('stays in the visible part of the page', () => {
    expect(placeTooltip({ anchor: { x: 100, y: 380 }, box, area, visible: { top: 0, bottom: 250 } }).top).toBe(150)
    expect(placeTooltip({ anchor: { x: 100, y: 10 }, box, area, visible: { top: 80, bottom: 700 } }).top).toBe(80)
    expect(placeTooltip({ anchor: { x: 100, y: 90 }, box: { width: 200, height: 260 }, area: { width: 800, height: 180 }, visible }).top).toBe(0)
  })
})
