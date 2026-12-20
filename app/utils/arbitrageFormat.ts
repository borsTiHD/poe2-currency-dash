/** Amounts of currency: whole numbers from 100, two decimals from 1, else three significant digits. */
export function formatArbitrageAmount(value: number, locale: string): string {
  if (!Number.isFinite(value)) return '–'
  const abs = Math.abs(value)
  if (abs >= 100) return value.toLocaleString(locale, { maximumFractionDigits: 0 })
  if (abs >= 1) return value.toLocaleString(locale, { maximumFractionDigits: 2 })
  return value.toLocaleString(locale, { maximumSignificantDigits: 3 })
}

/** Signed percent with one decimal; `suffix` lets callers show percentage points. */
export function formatArbitragePercent(value: number | null | undefined, locale: string, suffix = ' %'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '–'
  const text = value.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 })
  return `${value > 0 ? '+' : ''}${text}${suffix}`
}
