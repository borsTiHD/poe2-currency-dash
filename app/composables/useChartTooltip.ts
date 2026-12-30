import type { Chart, TooltipItem, TooltipModel } from 'chart.js'

export interface ChartTooltipItem {
  datasetIndex: number
  dataIndex: number
  x: number
  y: number
}

export interface ChartTooltipState {
  /** Hovered point in pixels of the chart. */
  anchor: { x: number, y: number }
  /** Hovered values, highest first. */
  items: ChartTooltipItem[]
  /** Dataset whose point is next to the pointer. */
  nearest: number
}

type HoverItem = Pick<TooltipItem<'line' | 'bar'>, 'parsed' | 'datasetIndex'>

/**
 * Hover state of a chart for `DashboardChartTooltip`, which replaces the tooltip Chart.js draws into the canvas:
 * that one is cut off at the edge of the chart and cannot align values in columns.
 */
export function useChartTooltip() {
  const hovered = shallowRef<ChartTooltipState | null>(null)

  function clearTooltip() {
    hovered.value = null
  }

  function external({ tooltip }: { chart: Chart, tooltip: TooltipModel<'line' | 'bar'> }) {
    const points = tooltip.opacity === 0 ? [] : tooltip.dataPoints ?? []
    const first = points[0]
    if (!first) {
      clearTooltip()
      return
    }
    const distance = (item: typeof first) => Math.abs(item.element.y - tooltip.caretY)
    hovered.value = {
      anchor: { x: first.element.x, y: tooltip.caretY },
      items: points.map(item => ({
        datasetIndex: item.datasetIndex,
        dataIndex: item.dataIndex,
        x: item.parsed.x ?? 0,
        y: item.parsed.y ?? 0
      })),
      nearest: points.reduce((best, item) => distance(item) < distance(best) ? item : best, first).datasetIndex
    }
  }

  const tooltipOptions = {
    enabled: false,
    position: 'nearest' as const,
    external,
    filter: (item: HoverItem) => item.parsed.y !== null && item.parsed.y !== undefined,
    itemSort: (a: HoverItem, b: HoverItem) => (b.parsed.y ?? Number.NEGATIVE_INFINITY) - (a.parsed.y ?? Number.NEGATIVE_INFINITY)
  }

  return { hovered, clearTooltip, tooltipOptions }
}
