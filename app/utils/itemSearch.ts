export interface SearchableItem {
  label: string
  description?: string
}

const NO_MATCH = 4

function rank(item: SearchableItem, term: string, words: string[]): number {
  const label = item.label.toLowerCase()
  if (label.startsWith(term)) return 0
  if (label.includes(` ${term}`)) return 1
  if (words.every(word => label.includes(word))) return 2
  const text = `${label} ${item.description?.toLowerCase() ?? ''}`
  return words.every(word => text.includes(word)) ? 3 : NO_MATCH
}

/** Items matching every word of the query: names starting with it first, matches in the description last. */
export function searchItems<T extends SearchableItem>(items: T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return items
  const term = words.join(' ')
  return items
    .map(item => ({ item, rank: rank(item, term, words) }))
    .filter(entry => entry.rank < NO_MATCH)
    .sort((a, b) => a.rank - b.rank)
    .map(entry => entry.item)
}
