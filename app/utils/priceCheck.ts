import type { ItemListEntry } from '~~/shared/types/poe'
import type { TrackedItemSearchCriteria } from '~~/shared/utils/trackedItemMatch'
import { buildEditorQuery, canSearch, editorTitle, editorToTradeParams, type ItemEditorState } from './itemEditor'

/** What the editor of the price check asks for. */
export interface PriceCheckSearch {
  title: string
  /** GGG Trade query of the link. */
  query: Record<string, unknown>
  /** For prices this server already knows (tracked items, recorded categories). */
  criteria: TrackedItemSearchCriteria
}

const MAX_KNOWN_ITEMS = 4

export function priceCheckSearch(state: ItemEditorState | null): PriceCheckSearch | null {
  if (!state || !canSearch(state)) return null
  const { baseType, name, term, rarity, minItemLevel, minQuality } = editorToTradeParams(state)
  return {
    title: editorTitle(state),
    query: buildEditorQuery(state),
    criteria: {
      baseType: baseType ?? state.item?.baseType,
      name: name ?? term,
      // A pasted rare item is only compared with rare ones, although the search also finds magic ones.
      rarity: rarity === 'nonunique' ? state.item?.rarity ?? rarity : rarity,
      minItemLevel,
      minQuality
    }
  }
}

/** Recorded items with exactly the searched name; the base type only counts without a name. */
export function findKnownItems(criteria: TrackedItemSearchCriteria, items: ItemListEntry[]): ItemListEntry[] {
  const wanted = (criteria.name || criteria.baseType || '').trim().toLowerCase()
  if (!wanted) return []
  return items.filter(item => item.name.toLowerCase() === wanted).slice(0, MAX_KNOWN_ITEMS)
}
