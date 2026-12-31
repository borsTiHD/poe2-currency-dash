import type { Scale } from 'chart.js'
import { describe, expect, it } from 'vitest'
import { chartBuckets, CHART_Y_AXIS_WIDTH } from '~/utils/chartInterval'
import { CHART_COLORS, fixedAxisWidth, timeScaleOptions } from '~/utils/chartOptions'

const local = (value: string) => new Date(value).getTime()

describe('chartBuckets', () => {
  it('returns the intervals of the window with their center', () => {
    const buckets = chartBuckets({ min: local('2026-12-18T00:00:00'), max: local('2026-12-18T08:00:00') }, '4h')
    expect(buckets).toEqual([
      { start: local('2026-12-18T00:00:00'), end: local('2026-12-18T04:00:00'), center: local('2026-12-18T02:00:00') },
      { start: local('2026-12-18T04:00:00'), end: local('2026-12-18T08:00:00'), center: local('2026-12-18T06:00:00') }
    ])
  })

  it('is empty without a window or interval', () => {
    expect(chartBuckets(null, '1h')).toEqual([])
    expect(chartBuckets({ min: 0, max: 1 }, null)).toEqual([])
  })
})

describe('timeScaleOptions', () => {
  const view = { min: local('2026-12-18T00:00:00'), max: local('2026-12-20T00:00:00') }
  const options = timeScaleOptions({ colors: CHART_COLORS.dark, locale: 'en', view })

  it('uses the visible window and the colors of the theme', () => {
    expect(options).toMatchObject({ type: 'linear', ...view, grid: { color: CHART_COLORS.dark.grid }, ticks: { color: CHART_COLORS.dark.text } })
    expect(timeScaleOptions({ colors: CHART_COLORS.light, locale: 'en' }).min).toBeUndefined()
  })

  it('puts the ticks inside the visible window and labels them', () => {
    const scale = { ...view, ticks: [] as Array<{ value: number }> } as unknown as Scale
    options.afterBuildTicks(scale)
    expect(scale.ticks.length).toBeGreaterThan(1)
    expect(scale.ticks.every(tick => tick.value >= view.min && tick.value <= view.max)).toBe(true)
    expect(options.ticks.callback.call(scale, scale.ticks[0]!.value)).not.toBe('')
  })
})

describe('fixedAxisWidth', () => {
  it('sets the same width for every chart', () => {
    const scale = { width: 12 } as Scale
    fixedAxisWidth(scale)
    expect(scale.width).toBe(CHART_Y_AXIS_WIDTH)
  })
})
