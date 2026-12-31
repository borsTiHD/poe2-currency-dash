const DARK_SERIES_COLORS = [
  '#7fb0d6', '#c58fd0', '#6fd0dd', '#e48fbf', '#b6c46a', '#d9dde6',
  '#9aa7ff', '#a88be8', '#5d8fe0', '#d7b8f5', '#9fe6f2', '#f2b3dc'
]

const LIGHT_SERIES_COLORS = [
  '#2f6e9e', '#8a4d98', '#1f7f92', '#a43f7a', '#5f6b14', '#4f5664',
  '#4b58c4', '#6a43b8', '#2850a8', '#7b52a6', '#2a8a9c', '#b04f97'
]

export function seriesColor(index: number, dark: boolean): string {
  const palette = dark ? DARK_SERIES_COLORS : LIGHT_SERIES_COLORS
  return palette[index % palette.length] ?? palette[0]!
}

export function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '')
  if (normalized.length !== 6) return hex
  const r = Number.parseInt(normalized.slice(0, 2), 16)
  const g = Number.parseInt(normalized.slice(2, 4), 16)
  const b = Number.parseInt(normalized.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
