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
    { id: 'stability', labelKey: 'layout.sections.stability', descriptionKey: 'layout.sections.stabilityDescription', icon: 'i-lucide-shield-check' },
    { id: 'movers', labelKey: 'layout.sections.movers', descriptionKey: 'layout.sections.moversDescription', icon: 'i-lucide-activity' },
    { id: 'volume', labelKey: 'layout.sections.volume', descriptionKey: 'layout.sections.volumeDescription', icon: 'i-lucide-chart-column' },
    { id: 'table', labelKey: 'layout.sections.table', descriptionKey: 'layout.sections.tableDescription', icon: 'i-lucide-table-2' }
  ],
  detail: [
    { id: 'rates', labelKey: 'layout.sections.rates', descriptionKey: 'layout.sections.ratesDescription', icon: 'i-lucide-scale' },
    { id: 'change', labelKey: 'layout.sections.change', descriptionKey: 'layout.sections.changeDescription', icon: 'i-lucide-chart-no-axes-column' },
    { id: 'volume', labelKey: 'layout.sections.volume', descriptionKey: 'layout.sections.volumeDescription', icon: 'i-lucide-chart-column' },
    { id: 'ggg', labelKey: 'layout.sections.ggg', descriptionKey: 'layout.sections.gggDescription', icon: 'i-lucide-arrow-left-right' }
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

/** Parses a comma separated cookie value; keys outside `known` and duplicates are dropped. */
export function parseKeyList(value: unknown, known: ReadonlySet<string>): string[] {
  if (typeof value !== 'string' || !value) return []
  const out: string[] = []
  for (const raw of value.split(',')) {
    const key = raw.trim()
    if (known.has(key) && !out.includes(key)) out.push(key)
  }
  return out
}

export function serializeKeyList(keys: string[]): string {
  return keys.join(',')
}

/** Parses the hidden sections cookie (`page.section` keys). */
export function parseHiddenSections(value: unknown): string[] {
  return parseKeyList(value, KNOWN_KEYS)
}

export const serializeHiddenSections = serializeKeyList

export function toggleKey(keys: string[], key: string, present: boolean): string[] {
  if (present) return keys.includes(key) ? keys : [...keys, key]
  return keys.includes(key) ? keys.filter(entry => entry !== key) : keys
}

export function setSectionHidden(keys: string[], page: LayoutPage, id: string, hidden: boolean): string[] {
  const key = sectionKey(page, id)
  if (!KNOWN_KEYS.has(key)) return keys
  return toggleKey(keys, key, hidden)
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

/** Explanatory texts (elements with the `layout-hint` class) can be hidden globally. */
export const HINTS_COOKIE = 'poe2-dashboard:hints'
export const HINTS_HIDDEN_VALUE = 'hidden'
export const HIDE_HINTS_CLASS = 'hide-hints'

/** Header navigation entries a user can hide; the market overview always stays. */
export const HIDEABLE_NAV_PATHS = ['/market', '/market-map', '/arbitrage', '/watchlist', '/portfolio', '/price-check', '/armoury'] as const
export const HIDDEN_NAV_COOKIE = 'poe2-dashboard:hidden-nav'
const HIDEABLE_NAV_SET: ReadonlySet<string> = new Set(HIDEABLE_NAV_PATHS)

export function parseHiddenNav(value: unknown): string[] {
  return parseKeyList(value, HIDEABLE_NAV_SET)
}

export function isNavPathHideable(path: string): boolean {
  return HIDEABLE_NAV_SET.has(path)
}

/** Keeps a link visible while its page is open, so the active entry never disappears. */
export function visibleNavLinks<T extends { to: string }>(links: T[], hidden: string[], active: (link: T) => boolean): T[] {
  return links.filter(link => !hidden.includes(link.to) || active(link))
}

/** Optional table columns; the name column and other fixed ones are never listed. */
export const TABLE_COLUMNS = {
  currency: ['price', 'comparison', 'change', 'volume'],
  market: ['category', 'price', 'change', 'volume', 'gggVolume', 'gggStock', 'gggSwing', 'listings'],
  portfolio: ['category', 'price', 'change', 'share']
} as const satisfies Record<string, readonly string[]>
export type LayoutTable = keyof typeof TABLE_COLUMNS
export const HIDDEN_COLUMNS_COOKIE = 'poe2-dashboard:hidden-columns'

export function columnKey(table: LayoutTable, column: string): string {
  return `${table}.${column}`
}

const KNOWN_COLUMN_KEYS: ReadonlySet<string> = new Set(
  (Object.entries(TABLE_COLUMNS) as Array<[LayoutTable, readonly string[]]>)
    .flatMap(([table, columns]) => columns.map(column => columnKey(table, column)))
)

export function parseHiddenColumns(value: unknown): string[] {
  return parseKeyList(value, KNOWN_COLUMN_KEYS)
}

export function setColumnHidden(keys: string[], table: LayoutTable, column: string, hidden: boolean): string[] {
  const key = columnKey(table, column)
  if (!KNOWN_COLUMN_KEYS.has(key)) return keys
  return toggleKey(keys, key, hidden)
}

export function hiddenColumnsOf(keys: string[], table: LayoutTable): string[] {
  return TABLE_COLUMNS[table].filter(column => keys.includes(columnKey(table, column)))
}

/** Drops sort entries of hidden columns; falls back to the first visible default or the name column. */
export function visibleSorting<T extends { id: string }>(sorting: T[], fallback: T[], visible: (id: string) => boolean, nameFallback: T): T[] {
  const active = sorting.filter(entry => visible(entry.id))
  if (active.length) return active
  const defaults = fallback.filter(entry => visible(entry.id))
  return defaults.length ? defaults : [nameFallback]
}
