const BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const

export function formatBytes(bytes: number, locale: string): string {
  const value = Number.isFinite(bytes) && bytes > 0 ? bytes : 0
  let index = 0
  let scaled = value
  while (scaled >= 1024 && index < BYTE_UNITS.length - 1) {
    scaled /= 1024
    index++
  }
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: BYTE_UNITS[index],
    unitDisplay: 'short',
    maximumFractionDigits: index === 0 || scaled >= 100 ? 0 : 1
  }).format(scaled)
}
