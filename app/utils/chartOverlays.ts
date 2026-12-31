import type { ChartArea, Scale } from 'chart.js'
import type { CurrencyPoint } from '~~/shared/types/poe'
import { isFinitePositive } from '~~/shared/utils/values'
import type { Candle } from '~/utils/candles'
import type { BucketCoverage, ChartBucket } from '~/utils/chartInterval'

/** What the drawing needs of a Chart.js chart. */
interface DrawnChart {
  ctx: CanvasRenderingContext2D
  chartArea: ChartArea
  scales: Record<string, Scale>
}

interface MissingBand {
  from: number
  to: number
  /** Before the first value, so nothing was recorded yet. */
  leading: boolean
}

/** Stretches of buckets without any value. */
export function missingBands(buckets: ChartBucket[], hasData: (bucket: ChartBucket) => boolean): MissingBand[] {
  const bands: MissingBand[] = []
  let start: ChartBucket | null = null
  let prev: ChartBucket | null = null
  let leading = true
  for (const bucket of buckets) {
    const has = hasData(bucket)
    if (!has && !start) start = bucket
    if (has) {
      if (start && prev) bands.push({ from: start.start, to: prev.end, leading })
      start = null
      leading = false
    }
    prev = bucket
  }
  if (start && prev) bands.push({ from: start.start, to: prev.end, leading })
  return bands
}

export function drawMissingBands(chart: DrawnChart, bands: MissingBand[], options: { isDark: boolean, fontFamily: string, label: (band: MissingBand) => string }) {
  const { ctx, chartArea, scales } = chart
  const x = scales.x
  if (!bands.length || !x) return
  ctx.save()
  for (const band of bands) {
    const left = Math.max(chartArea.left, x.getPixelForValue(band.from))
    const right = Math.min(chartArea.right, x.getPixelForValue(band.to))
    if (right <= left) continue
    ctx.fillStyle = options.isDark ? 'rgba(232,223,204,0.04)' : 'rgba(40,35,29,0.05)'
    ctx.fillRect(left, chartArea.top, right - left, chartArea.bottom - chartArea.top)
    if (right - left > 96) {
      ctx.fillStyle = options.isDark ? 'rgba(232,223,204,0.5)' : 'rgba(40,35,29,0.55)'
      ctx.font = `11px ${options.fontFamily}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(options.label(band), (left + right) / 2, chartArea.top + 12)
    }
  }
  ctx.restore()
}

/** Runs `draw` with the canvas clipped to the plot area. */
function drawInPlot(chart: DrawnChart, draw: (scales: { x: Scale, y: Scale }) => void) {
  const { ctx, chartArea, scales: { x, y } } = chart
  if (!x || !y) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(chartArea.left, chartArea.top, chartArea.right - chartArea.left, chartArea.bottom - chartArea.top)
  ctx.clip()
  draw({ x, y })
  ctx.restore()
}

/** Candles over their buckets: running ones hollow, those with few snapshots faded with a dashed wick. */
export function drawCandles(chart: DrawnChart, buckets: ChartBucket[], options: {
  up: string
  down: string
  /** Inside of a hollow candle. */
  hollow: string
  candlesAt: (bucket: ChartBucket) => Array<{ candle: Candle | undefined, coverage: BucketCoverage | null }>
}) {
  const { ctx, chartArea } = chart
  drawInPlot(chart, ({ x, y }) => {
    for (const bucket of buckets) {
      const left = x.getPixelForValue(bucket.start)
      const right = x.getPixelForValue(bucket.end)
      if (right < chartArea.left || left > chartArea.right) continue
      const xCenter = x.getPixelForValue(bucket.center)
      const bodyWidth = Math.max(1, Math.min(18, (right - left) * 0.7))
      for (const { candle, coverage } of options.candlesAt(bucket)) {
        if (!candle) continue
        const { o: open, h: high, l: low, c: close } = candle
        if (![open, high, low, close].every(isFinitePositive)) continue
        const color = close >= open ? options.up : options.down
        ctx.globalAlpha = coverage?.partial ? 0.4 : 1
        ctx.strokeStyle = color
        ctx.fillStyle = color
        ctx.lineWidth = 1
        ctx.setLineDash(coverage?.partial ? [2, 2] : [])
        ctx.beginPath()
        ctx.moveTo(xCenter, y.getPixelForValue(high))
        ctx.lineTo(xCenter, y.getPixelForValue(low))
        ctx.stroke()
        ctx.setLineDash([])
        const yOpen = y.getPixelForValue(open)
        const yClose = y.getPixelForValue(close)
        const top = Math.min(yOpen, yClose)
        const height = Math.max(1, Math.abs(yClose - yOpen))
        if (coverage?.forming) {
          ctx.fillStyle = options.hollow
          ctx.fillRect(xCenter - bodyWidth / 2, top, bodyWidth, height)
          ctx.strokeRect(xCenter - bodyWidth / 2 + 0.5, top + 0.5, Math.max(0, bodyWidth - 1), Math.max(0, height - 1))
        } else {
          ctx.fillRect(xCenter - bodyWidth / 2, top, bodyWidth, height)
        }
      }
    }
  })
}

/** Lowest to highest value of every bucket behind the lines. */
export function drawRangeBands(chart: DrawnChart, buckets: ChartBucket[], series: Array<{ color: string, points: Map<number, CurrencyPoint> }>, options: { allowNegative: boolean }) {
  const { ctx } = chart
  drawInPlot(chart, ({ x, y }) => {
    for (const { color, points } of series) {
      ctx.fillStyle = color
      for (const bucket of buckets) {
        const { h: high, l: low } = points.get(bucket.start) ?? {}
        if (high === undefined || low === undefined || !Number.isFinite(high) || !Number.isFinite(low) || high <= low) continue
        if (!options.allowNegative && low <= 0) continue
        const width = Math.max(1, (x.getPixelForValue(bucket.end) - x.getPixelForValue(bucket.start)) * 0.9)
        const yHigh = y.getPixelForValue(high)
        ctx.fillRect(x.getPixelForValue(bucket.center) - width / 2, yHigh, width, y.getPixelForValue(low) - yHigh)
      }
    }
  })
}
