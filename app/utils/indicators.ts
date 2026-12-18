import { MOVING_AVERAGE_PERIOD } from '~/utils/chartInterval'

export const CHART_INDICATORS = ['ma', 'bollinger', 'rsi', 'volatility'] as const
export type ChartIndicator = typeof CHART_INDICATORS[number]

/** Indicators drawn on the price chart; the others get their own panel below it. */
export const OVERLAY_INDICATORS: readonly ChartIndicator[] = ['ma', 'bollinger']
export const PANEL_INDICATORS: readonly ChartIndicator[] = ['rsi', 'volatility']

export const BOLLINGER_PERIOD = 20
export const BOLLINGER_STD_DEV = 2
export const RSI_PERIOD = 14
export const RSI_OVERBOUGHT = 70
export const RSI_OVERSOLD = 30
export const VOLATILITY_PERIOD = 20

export interface TimedValue {
  t: number
  v: number
}

export interface BollingerPoint {
  t: number
  mid: number
  upper: number
  lower: number
}

export function isChartIndicator(value: unknown): value is ChartIndicator {
  return typeof value === 'string' && (CHART_INDICATORS as readonly string[]).includes(value)
}

/** Parses `indicators=ma,rsi` (URL query); unknown entries are dropped, order follows CHART_INDICATORS. */
export function parseIndicators(value: unknown): ChartIndicator[] {
  const raw = Array.isArray(value) ? value.join(',') : typeof value === 'string' ? value : ''
  const wanted = new Set(raw.split(',').map(part => part.trim().toLowerCase()).filter(isChartIndicator))
  return CHART_INDICATORS.filter(indicator => wanted.has(indicator))
}

export function serializeIndicators(indicators: readonly ChartIndicator[]): string {
  return CHART_INDICATORS.filter(indicator => indicators.includes(indicator)).join(',')
}

/** Candles (closes) an indicator needs before it produces its first value. */
export function indicatorMinCandles(indicator: ChartIndicator): number {
  switch (indicator) {
    case 'ma': return MOVING_AVERAGE_PERIOD
    case 'bollinger': return BOLLINGER_PERIOD
    case 'rsi': return RSI_PERIOD + 1
    case 'volatility': return VOLATILITY_PERIOD + 1
  }
}

function finitePositive(points: readonly TimedValue[]): TimedValue[] {
  return points.filter(point => Number.isFinite(point.v) && point.v > 0)
}

/** Bollinger bands: simple moving average ± k population standard deviations of the closes. */
export function bollingerBands(points: readonly TimedValue[], period = BOLLINGER_PERIOD, k = BOLLINGER_STD_DEV): BollingerPoint[] {
  const values = finitePositive(points)
  const out: BollingerPoint[] = []
  let sum = 0
  let sumSq = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!.v
    sum += v
    sumSq += v * v
    if (i >= period) {
      const old = values[i - period]!.v
      sum -= old
      sumSq -= old * old
    }
    if (i < period - 1) continue
    const mean = sum / period
    const std = Math.sqrt(Math.max(0, sumSq / period - mean * mean))
    out.push({ t: values[i]!.t, mid: mean, upper: mean + k * std, lower: mean - k * std })
  }
  return out
}

/** Relative strength index with Wilder smoothing (0–100). Flat input yields 50. */
export function rsi(points: readonly TimedValue[], period = RSI_PERIOD): TimedValue[] {
  const values = finitePositive(points)
  if (values.length <= period) return []
  let gain = 0
  let loss = 0
  for (let i = 1; i <= period; i++) {
    const change = values[i]!.v - values[i - 1]!.v
    if (change > 0) gain += change
    else loss -= change
  }
  let avgGain = gain / period
  let avgLoss = loss / period
  const value = () => {
    if (avgGain === 0 && avgLoss === 0) return 50
    if (avgLoss === 0) return 100
    return 100 - 100 / (1 + avgGain / avgLoss)
  }
  const out: TimedValue[] = [{ t: values[period]!.t, v: value() }]
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i]!.v - values[i - 1]!.v
    avgGain = (avgGain * (period - 1) + Math.max(0, change)) / period
    avgLoss = (avgLoss * (period - 1) + Math.max(0, -change)) / period
    out.push({ t: values[i]!.t, v: value() })
  }
  return out
}

/** Rolling volatility: sample standard deviation of log returns over `period` candles, in percent per candle. */
export function volatility(points: readonly TimedValue[], period = VOLATILITY_PERIOD): TimedValue[] {
  const values = finitePositive(points)
  const returns: TimedValue[] = []
  for (let i = 1; i < values.length; i++) returns.push({ t: values[i]!.t, v: Math.log(values[i]!.v / values[i - 1]!.v) })
  const out: TimedValue[] = []
  if (period < 2) return out
  for (let i = period - 1; i < returns.length; i++) {
    const window = returns.slice(i - period + 1, i + 1)
    const mean = window.reduce((sum, item) => sum + item.v, 0) / period
    const variance = window.reduce((sum, item) => sum + (item.v - mean) ** 2, 0) / (period - 1)
    out.push({ t: returns[i]!.t, v: Math.sqrt(variance) * 100 })
  }
  return out
}
