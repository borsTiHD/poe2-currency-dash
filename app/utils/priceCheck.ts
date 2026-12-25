import type { ItemListEntry } from '~~/shared/types/poe'
import type { TrackedItemSearchCriteria } from '~~/shared/utils/trackedItemMatch'

/** What the item or the form of the price check asks for. */
export interface PriceCheckSearch {
  title: string
  /** GGG Trade query of the link. */
  query: Record<string, unknown>
  /** For prices this server already knows (tracked items, recorded categories). */
  criteria: TrackedItemSearchCriteria
}

const MAX_KNOWN_ITEMS = 4

/** Recorded items with exactly the searched name; the base type only counts without a name. */
export function findKnownItems(criteria: TrackedItemSearchCriteria, items: ItemListEntry[]): ItemListEntry[] {
  const wanted = (criteria.name || criteria.baseType || '').trim().toLowerCase()
  if (!wanted) return []
  return items.filter(item => item.name.toLowerCase() === wanted).slice(0, MAX_KNOWN_ITEMS)
}
