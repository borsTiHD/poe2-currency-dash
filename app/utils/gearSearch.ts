import { tradeStatKey } from '~~/shared/utils/tradeStats'
import { gearLabelsOf, type GearStat, type ReadEntry } from './gearStats'
import { TOTAL_TEXTS, type EditorRowLabel, type ItemTotalId } from './itemEditor'
import { buildItemPreview, itemAsPreview, VALUE_NAMES, withLimits, type ItemPreview, type ItemPreviewLine } from './itemPreview'
import { hasEveryWord, searchWords } from './itemSearch'

/** Shorter terms would find nearly everything. */
const MIN_GEAR_QUERY_LENGTH = 2

/** Translated name of a value or total, see `itemEditor.filters`. */
type NameOf = (label: EditorRowLabel) => string

/** What the search found on one item or wish. */
export interface GearHit<Source extends ReadEntry> {
  source: Source
  lines: string[]
}

const onlyWords = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Words of a usable term, `null` for everything else. */
export function gearQueryWords(query: string): string[] | null {
  const words = onlyWords(query)
  return words.length < MIN_GEAR_QUERY_LENGTH ? null : searchWords(words)
}

/** In the English wording only the start of a word counts: "res" is no Threshold and no Crest Shield. */
function startsWords(text: string, words: string[]): boolean {
  const spaced = ` ${onlyWords(text).toLowerCase()}`
  return words.every(word => spaced.includes(` ${word}`))
}

/** All words have to be in the same name: "fire" of one and "leech" of another mean nothing together. */
function isFoundLabel(label: EditorRowLabel, words: string[], nameOf: NameOf): boolean {
  // German names are one long word: "resistenz" is part of "Feuerresistenz".
  return hasEveryWord(nameOf(label), words) || [VALUE_NAMES[label], TOTAL_TEXTS[label as ItemTotalId]].some(name => name && startsWords(name, words))
}

/** A line also counts for the sums it belongs to: "to all Elemental Resistances" is fire resistance, too. */
function isFoundLine({ label, value, text }: ItemPreviewLine, words: string[], nameOf: NameOf): boolean {
  const labels = value ? [value] : gearLabelsOf(tradeStatKey(text)).map(([id]) => id)
  return startsWords(`${label ?? ''} ${text}`, words) || labels.some(id => isFoundLabel(id, words, nameOf))
}

const isFoundTitle = ({ name, baseType, magicName, itemClass }: ItemPreview, words: string[]) => startsWords([name, baseType, magicName, itemClass].filter(Boolean).join(' '), words)

/** The card of an item or wish with everything marked that the search finds; its requirements are not searched. */
export function markFound(preview: ItemPreview, words: string[], nameOf: NameOf): ItemPreview {
  const mark = (lines: ItemPreviewLine[]) => lines.map(line => isFoundLine(line, words, nameOf) ? { ...line, found: true } : line)
  return {
    ...preview,
    properties: mark(preview.properties),
    mods: preview.mods.map(mark),
    corrupted: preview.corrupted && mark([preview.corrupted])[0],
    titleFound: isFoundTitle(preview, words)
  }
}

/** The card a search looks at, the same as the page shows. */
export function gearPreview({ pasted, search }: Pick<ReadEntry, 'pasted' | 'search'>): ItemPreview | null {
  if (pasted) return itemAsPreview(pasted)
  return search ? withLimits(buildItemPreview(search), search) : null
}

export function findInGear<Source extends ReadEntry>(sources: Source[], words: string[], nameOf: NameOf): Array<GearHit<Source>> {
  return sources.flatMap((source) => {
    const preview = gearPreview(source)
    if (!preview) return []
    const { titleFound, properties, mods, corrupted } = markFound(preview, words, nameOf)
    const lines = [...properties, ...mods.flat(), ...(corrupted ? [corrupted] : [])].filter(({ found }) => found).map(({ label, text }) => label ? `${label}: ${text}` : text)
    return titleFound || lines.length ? [{ source, lines }] : []
  })
}

/** The sums the search means; a sum of several values is not found by the name of one of them. */
export function findGearStats(stats: GearStat[], words: string[], nameOf: NameOf): GearStat[] {
  return stats.filter(({ label, statText, text }) => label ? isFoundLabel(label, words, nameOf) : startsWords(text ?? statText ?? '', words))
}
