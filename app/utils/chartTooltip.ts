import type { CurrencyPoint } from '~~/shared/types/poe'

export interface ChartTooltipRow {
  key: string
  label: string
  value: string
  /** Second, quieter value, named by `columns.detail`. */
  detail?: string
  color?: string
  image?: string
}

export interface ChartTooltipCell {
  label: string
  value: string
  strong?: boolean
}

export interface ChartTooltipContent {
  title: string
  subtitle?: string
  rows: ChartTooltipRow[]
  columns?: { value: string, detail: string }
  /** Values of a single series, shown below its row (open, high, low, close). */
  cells?: ChartTooltipCell[]
  /** Lines that are no series, e.g. indicators. */
  extraRows?: ChartTooltipRow[]
  notes?: string[]
  /** Row next to the pointer; long lists are cut around it. */
  focusKey?: string
  /** Row of the highlighted series, the others are dimmed. */
  highlightKey?: string
}

/** Longer lists only show the rows around the pointer. */
export const MAX_TOOLTIP_ROWS = 12
/** On small screens, where the tooltip covers the chart. */
export const MAX_TOOLTIP_ROWS_NARROW = 8

/**
 * Whether open, high, low and close of an interval say more than its close: it needs several snapshots and values
 * that also differ as displayed. The open of a candle is the previous close, so candles are judged by their point, too.
 */
export function hasPriceRange(point: CurrencyPoint | undefined, format: (value: number) => string): boolean {
  if (!point || (point.n ?? 1) < 2) return false
  const { o, h, l, v } = point
  if (o === undefined || h === undefined || l === undefined) return false
  return new Set([o, h, l, v].map(format)).size > 1
}

/** Part of a list of `count` rows to show, with `focus` in the middle where possible. */
export function tooltipRowWindow(count: number, focus: number, max = MAX_TOOLTIP_ROWS): { start: number, end: number } {
  if (count <= max) return { start: 0, end: count }
  const start = Math.min(Math.max(0, focus - Math.floor(max / 2)), count - max)
  return { start, end: start + max }
}

export type ChartTooltipNoteKind = 'forming' | 'partial' | 'calculated'

export interface ChartTooltipNote {
  kind: ChartTooltipNoteKind
  count: number
  total: number
}

export interface MergedTooltipNote {
  kind: ChartTooltipNoteKind
  count: string
  total: string
  /** Series the note is about, empty when it is about all of them. */
  names: string[]
}

const NOTE_KINDS: ChartTooltipNoteKind[] = ['forming', 'partial', 'calculated']

function numberSpan(values: number[]): string {
  const min = Math.min(...values)
  const max = Math.max(...values)
  return min === max ? String(min) : `${min}–${max}`
}

/** One note per kind instead of one per series, different numbers become a span. */
export function mergeTooltipNotes(series: Array<{ name: string, notes: ChartTooltipNote[] }>): MergedTooltipNote[] {
  return NOTE_KINDS.flatMap((kind) => {
    const found = series.flatMap(({ name, notes }) => notes.filter(note => note.kind === kind).map(note => ({ name, note })))
    if (!found.length) return []
    return [{
      kind,
      count: numberSpan(found.map(entry => entry.note.count)),
      total: numberSpan(found.map(entry => entry.note.total)),
      names: found.length === series.length ? [] : found.map(entry => entry.name)
    }]
  })
}

export function shortNameList(names: string[], max = 2): string {
  const shown = names.slice(0, max).join(', ')
  return names.length > max ? `${shown} +${names.length - max}` : shown
}

export interface TooltipPlacement {
  /** Position of the pointer's point inside the chart. */
  anchor: { x: number, y: number }
  box: { width: number, height: number }
  area: { width: number, height: number }
  /** Visible part of the page, measured from the top of the chart. */
  visible: { top: number, bottom: number }
}

const TOOLTIP_GAP = 14

/**
 * Beside the hovered point, on the right if there is room. In narrow charts neither side has room: then it covers the
 * chart, at the edge away from the point. Never leaves the chart sideways; if it is higher than the chart it may
 * leave it up or down as long as it stays visible.
 */
export function placeTooltip({ anchor, box, area, visible }: TooltipPlacement): { left: number, top: number } {
  const right = anchor.x + TOOLTIP_GAP
  const left = anchor.x - TOOLTIP_GAP - box.width
  const lowest = Math.max(0, area.height - box.height)
  let x: number
  let y: number
  if (right + box.width <= area.width || left >= 0) {
    x = right + box.width <= area.width ? right : left
    y = Math.min(Math.max(0, anchor.y - box.height / 2), lowest)
  } else {
    x = Math.max(0, Math.min(anchor.x - box.width / 2, area.width - box.width))
    y = anchor.y > area.height / 2 ? 0 : lowest
  }
  return { left: Math.round(x), top: Math.round(Math.max(visible.top, Math.min(y, visible.bottom - box.height))) }
}
