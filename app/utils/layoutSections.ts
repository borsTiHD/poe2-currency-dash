export const LAYOUT_PAGES = ['dashboard', 'detail'] as const
export type LayoutPage = typeof LAYOUT_PAGES[number]

export interface LayoutSection {
  id: string
  labelKey: string
  descriptionKey: string
  icon: string
}

/** Optional page sections a user can hide; controls, main chart and alerts are never listed here. */
export const LAYOUT_SECTIONS: Record<LayoutPage, LayoutSection[]> = {
  dashboard: [
    { id: 'stats', labelKey: 'layout.sections.stats', descriptionKey: 'layout.sections.statsDescription', icon: 'i-lucide-layout-dashboard' },
    { id: 'recommendation', labelKey: 'layout.sections.recommendation', descriptionKey: 'layout.sections.recommendationDescription', icon: 'i-lucide-telescope' },
    { id: 'movers', labelKey: 'layout.sections.movers', descriptionKey: 'layout.sections.moversDescription', icon: 'i-lucide-activity' },
    { id: 'volume', labelKey: 'layout.sections.volume', descriptionKey: 'layout.sections.volumeDescription', icon: 'i-lucide-chart-column' },
    { id: 'table', labelKey: 'layout.sections.table', descriptionKey: 'layout.sections.tableDescription', icon: 'i-lucide-table-2' }
  ],
  detail: [
    { id: 'rates', labelKey: 'layout.sections.rates', descriptionKey: 'layout.sections.ratesDescription', icon: 'i-lucide-scale' },
    { id: 'change', labelKey: 'layout.sections.change', descriptionKey: 'layout.sections.changeDescription', icon: 'i-lucide-chart-no-axes-column' },
    { id: 'volume', labelKey: 'layout.sections.volume', descriptionKey: 'layout.sections.volumeDescription', icon: 'i-lucide-chart-column' }
  ]
}

export const HIDDEN_SECTIONS_COOKIE = 'poe2-dashboard:hidden-sections'

export function sectionKey(page: LayoutPage, id: string): string {
  return `${page}.${id}`
}

const KNOWN_KEYS = new Set(
  (Object.entries(LAYOUT_SECTIONS) as Array<[LayoutPage, LayoutSection[]]>)
    .flatMap(([page, sections]) => sections.map(section => sectionKey(page, section.id)))
)

/** Parses the cookie value (comma separated `page.section` keys); unknown keys are dropped. */
export function parseHiddenSections(value: unknown): string[] {
  if (typeof value !== 'string' || !value) return []
  const out: string[] = []
  for (const raw of value.split(',')) {
    const key = raw.trim()
    if (KNOWN_KEYS.has(key) && !out.includes(key)) out.push(key)
  }
  return out
}

export function serializeHiddenSections(keys: string[]): string {
  return keys.join(',')
}

export function setSectionHidden(keys: string[], page: LayoutPage, id: string, hidden: boolean): string[] {
  const key = sectionKey(page, id)
  if (!KNOWN_KEYS.has(key)) return keys
  if (hidden) return keys.includes(key) ? keys : [...keys, key]
  return keys.includes(key) ? keys.filter(entry => entry !== key) : keys
}

export function showAllSections(keys: string[], page: LayoutPage): string[] {
  const prefix = `${page}.`
  return keys.filter(key => !key.startsWith(prefix))
}

export function findLayoutSection(page: LayoutPage, id: string): LayoutSection | undefined {
  return LAYOUT_SECTIONS[page].find(section => section.id === id)
}

/** Hidden sections of a page in their display order. */
export function hiddenSectionsOf(keys: string[], page: LayoutPage): LayoutSection[] {
  return LAYOUT_SECTIONS[page].filter(section => keys.includes(sectionKey(page, section.id)))
}
