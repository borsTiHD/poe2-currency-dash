import type { ChartOptions, Scale } from 'chart.js'
import { CHART_Y_AXIS_WIDTH, formatTimeTick, tickStepIsSubDay, timeTicks, type TimeWindow } from '~/utils/chartInterval'

export interface ChartColors {
  grid: string
  /** Axis labels, axis titles and legend. */
  text: string
  /** Zero line and other guides. */
  guide: string
  up: string
  down: string
  /** Line of a single value, e.g. an indicator. */
  accent: string
}

export const CHART_COLORS: Record<'light' | 'dark', ChartColors> = {
  light: { grid: 'rgba(40,35,29,0.08)', text: '#584f42', guide: 'rgba(40,35,29,0.35)', up: '#2f7d68', down: '#b23e21', accent: '#9a6f22' },
  dark: { grid: 'rgba(232,223,204,0.07)', text: '#ada18d', guide: 'rgba(232,223,204,0.35)', up: '#5db59a', down: '#e5765a', accent: '#d9b25f' }
}

/** Size, hover and animation of every chart; hovered points appear without animation. */
export function baseChartOptions() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 150 },
    transitions: { active: { animation: { duration: 0 } } }
  } satisfies ChartOptions<'line' | 'bar'>
}

/** Linear x axis in epoch ms with ticks at local boundaries (hours, days, ...). */
export function timeScaleOptions(options: { colors: ChartColors, locale: string, view?: TimeWindow | null }) {
  return {
    type: 'linear' as const,
    min: options.view?.min,
    max: options.view?.max,
    offset: false,
    grid: { color: options.colors.grid, offset: false },
    afterBuildTicks: (scale: Scale) => {
      scale.ticks = timeTicks(scale.min, scale.max).map(value => ({ value }))
    },
    ticks: {
      color: options.colors.text,
      maxRotation: 0,
      callback(this: Scale, value: string | number) {
        return formatTimeTick(Number(value), tickStepIsSubDay(this.min, this.max), options.locale)
      }
    }
  }
}

/** Same y axis width in all charts below each other, so their x axes line up. */
export function fixedAxisWidth(scale: Scale) {
  scale.width = CHART_Y_AXIS_WIDTH
}
