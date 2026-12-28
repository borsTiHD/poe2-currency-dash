import type { TradeStatGroupKey, TradeStatTable } from '~~/shared/utils/tradeStats'
import { TRADE_STAT_GROUPS } from '~~/shared/utils/tradeStats'
import type { ItemModKind, ItemTextMod } from './itemText'

const NUMBER = /[+-]?(?:\d+(?:\.\d+)?|#)/g
const SCOPE_SUFFIX = / \((Local|Global)\)$/
const MAX_MOD_LINES = 4

const KIND_GROUPS: Record<ItemModKind, TradeStatGroupKey[]> = {
  explicit: ['e', 'd', 'f', 'c'],
  crafted: ['e', 'c'],
  fractured: ['e', 'f'],
  desecrated: ['e', 'd'],
  implicit: ['i'],
  enchant: ['n'],
  rune: ['r'],
  skill: ['s', 'e']
}

interface StatCandidate {
  /** Stat text without `(Local)`/`(Global)`. */
  text: string
  tokens: string[]
  local: boolean
  stats: string[]
}

export type TradeStatIndex = Map<string, StatCandidate[]>

export interface MatchedMod {
  kind: ItemModKind
  /** Mod text as on the item. */
  text: string
  /** Text of the stat list, `#` = value. */
  statText: string
  /** GGG stat ids, any of them counts. */
  ids: string[]
  /** Ids of the variant that only affects the item itself. */
  localIds: string[]
  /** Mean of the values, like GGG compares ranges ("Adds # to #"); missing for mods without a value. */
  value?: number
  decimals: number
  /** The stat list words it the other way round (e.g. increased instead of reduced), so the value is negative. */
  inverted: boolean
}

export interface ModMatchResult {
  matched: MatchedMod[]
  unmatched: string[]
}

function statKey(text: string): string {
  return text.replace(NUMBER, '#').replace(/\s+/g, ' ').trim().toLowerCase()
}

export function buildTradeStatIndex(table: TradeStatTable): TradeStatIndex {
  const index: TradeStatIndex = new Map()
  for (const [raw, stats] of Object.entries(table)) {
    const scope = raw.match(SCOPE_SUFFIX)
    const text = scope ? raw.slice(0, scope.index) : raw
    const key = statKey(text)
    const candidate = { text, tokens: text.match(NUMBER) ?? [], local: scope?.[1] === 'Local', stats }
    const list = index.get(key)
    if (list) list.push(candidate)
    else index.set(key, [candidate])
  }
  return index
}

function idsFor(candidates: StatCandidate[], kind: ItemModKind): string[] {
  for (const group of KIND_GROUPS[kind]) {
    const ids = candidates.flatMap(candidate => candidate.stats
      .filter(stat => stat.split(':')[1]!.includes(group))
      .map(stat => `${TRADE_STAT_GROUPS[group]}.${stat.split(':')[0]}`))
    if (ids.length) return [...new Set(ids)]
  }
  return []
}

const isValue = (token: string) => token.includes('#')

function matchText(text: string, kind: ItemModKind, index: TradeStatIndex, inverted = false): MatchedMod | null {
  const numbers = text.match(NUMBER) ?? []
  const fitting = (index.get(statKey(text)) ?? []).filter(candidate => candidate.tokens.length === numbers.length
    && candidate.tokens.every((token, i) => isValue(token) || Number(token) === Number(numbers[i])))
  if (!fitting.length) return null
  // Numbers that are part of the text ("within 2m") are more specific than a value.
  const literals = (candidate: StatCandidate) => candidate.tokens.filter(token => !isValue(token)).length
  const most = Math.max(...fitting.map(literals))
  const best = fitting.filter(candidate => literals(candidate) === most)
  const ids = idsFor(best.filter(candidate => !candidate.local), kind)
  const localIds = idsFor(best.filter(candidate => candidate.local), kind)
  if (!ids.length && !localIds.length) return null
  const values = numbers.filter((_, i) => isValue(best[0]!.tokens[i]!))
  const value = values.length ? values.reduce((sum, entry) => sum + Number(entry), 0) / values.length : undefined
  return {
    kind,
    text,
    statText: best[0]!.text,
    ids,
    localIds,
    value: value === undefined ? undefined : inverted ? -value : value,
    decimals: Math.max(0, ...values.map(entry => entry.split('.')[1]?.length ?? 0)),
    inverted
  }
}

const OPPOSITES: Array<[RegExp, string]> = [
  [/\breduced\b/, 'increased'],
  [/\bincreased\b/, 'reduced'],
  [/\bless\b/, 'more'],
  [/\bmore\b/, 'less'],
  [/\bfewer\b/, 'additional']
]

function matchWithOpposite(text: string, kind: ItemModKind, index: TradeStatIndex): MatchedMod | null {
  const direct = matchText(text, kind, index)
  if (direct) return direct
  for (const [word, opposite] of OPPOSITES) {
    if (!word.test(text)) continue
    const match = matchText(text.replace(word, opposite), kind, index, true)
    if (match) return { ...match, text }
  }
  return null
}

/** Finds the GGG stats of the copied mods; a stat can span several lines, a block can hold several stats. */
export function matchItemMods(mods: ItemTextMod[], index: TradeStatIndex): ModMatchResult {
  const matched: MatchedMod[] = []
  const unmatched: string[] = []
  for (const mod of mods) {
    let at = 0
    while (at < mod.lines.length) {
      let found: MatchedMod | null = null
      let length = Math.min(MAX_MOD_LINES, mod.lines.length - at)
      for (; length > 0; length--) {
        found = matchWithOpposite(mod.lines.slice(at, at + length).join('\n'), mod.kind, index)
        if (found) break
      }
      if (found) {
        matched.push(found)
        at += length
        continue
      }
      const line = mod.lines[at]!
      // Lines without a mark can also be a description or the flavour text of a unique item.
      if (mod.marked || /\d/.test(line)) unmatched.push(line)
      at++
    }
  }
  return { matched, unmatched }
}
