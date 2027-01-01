export interface SearchableItem {
  label: string
  description?: string
}

const NO_MATCH = 4

/** Words of a query in lower case. */
export function searchWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean)
}

/** Whether every word is somewhere in the text, also inside of another word. */
export function hasEveryWord(text: string, words: string[]): boolean {
  const lower = text.toLowerCase()
  return words.every(word => lower.includes(word))
}

function rank(item: SearchableItem, term: string, words: string[]): number {
  const label = item.label.toLowerCase()
  if (label.startsWith(term)) return 0
  if (label.includes(` ${term}`)) return 1
  if (hasEveryWord(label, words)) return 2
  return hasEveryWord(`${label} ${item.description ?? ''}`, words) ? 3 : NO_MATCH
}

/** Items matching every word of the query: names starting with it first, matches in the description last. */
export function searchItems<T extends SearchableItem>(items: T[], query: string): T[] {
  const words = searchWords(query)
  if (!words.length) return items
  const term = words.join(' ')
  return items
    .map(item => ({ item, rank: rank(item, term, words) }))
    .filter(entry => entry.rank < NO_MATCH)
    .sort((a, b) => a.rank - b.rank)
    .map(entry => entry.item)
}

export interface TextPart {
  text: string
  match: boolean
}

/** Splits a text at the words of the query, so the matches can be marked. */
export function highlightParts(text: string, query: string): TextPart[] {
  const words = searchWords(query)
  const lower = text.toLowerCase()
  if (!words.length || lower.length !== text.length) return [{ text, match: false }]
  const marked = new Array<boolean>(text.length).fill(false)
  for (const word of words) {
    for (let at = lower.indexOf(word); at >= 0; at = lower.indexOf(word, at + 1)) {
      marked.fill(true, at, at + word.length)
    }
  }
  const parts: TextPart[] = []
  for (let index = 0; index < text.length; index++) {
    const last = parts.at(-1)
    if (last && last.match === marked[index]) last.text += text[index]
    else parts.push({ text: text[index]!, match: marked[index]! })
  }
  return parts
}
