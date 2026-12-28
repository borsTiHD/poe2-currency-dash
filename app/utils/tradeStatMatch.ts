import type { TradeStatCandidate, TradeStatGroupKey, TradeStatIndex, TradeStatTable, TradeStatVariants } from '~~/shared/utils/tradeStats'
import { COVERED_BY_EXPLICIT, STAT_NUMBER, TRADE_STAT_GROUPS, fittingTradeStats, isStatValue, tradeStatsForClass } from '~~/shared/utils/tradeStats'
import type { ItemModKind, ParsedItemText } from './itemText'

const MAX_MOD_LINES = 4

const KIND_GROUPS: Record<ItemModKind, TradeStatGroupKey[]> = {
  explicit: ['e', 'd', 'f', 'c'],
  crafted: ['e', 'c'],
  fractured: ['e', 'f'],
  desecrated: ['e', 'd'],
  implicit: ['i'],
  enchant: ['n'],
  rune: ['r'],
  skill: ['s', 'e'],
  relic: ['l']
}

const KIND_OF_GROUP: Record<TradeStatGroupKey, ItemModKind> = {
  e: 'explicit',
  i: 'implicit',
  n: 'enchant',
  r: 'rune',
  d: 'desecrated',
  f: 'fractured',
  c: 'crafted',
  s: 'skill',
  l: 'relic'
}

/** GGG stat ids per kind of mod. `explicit` also finds desecrated, fractured and crafted mods. */
export type StatOrigins = Partial<Record<ItemModKind, string[]>>

export interface MatchedMod {
  kind: ItemModKind
  /** Mod text as on the item. */
  text: string
  /** Text of the stat list, `#` = value. */
  statText: string
  /** Which numbers of `text` are values, the others are fixed ("within 2m"). */
  rolls: boolean[]
  /** GGG stat ids, any of them counts. */
  ids: string[]
  /** Ids of the variant that only affects the item itself. */
  localIds: string[]
  /** The same stat for every kind of mod GGG lists it for. */
  origins: StatOrigins
  localOrigins: StatOrigins
  /** Mean of the values, like GGG compares ranges ("Adds # to #"); missing for mods without a value. */
  value?: number
  decimals: number
  /** Tier named in the item text, 1 = best. */
  tier?: number
  /** The stat list words it the other way round (e.g. increased instead of reduced), so lower values are better. */
  inverted: boolean
}

export interface UnmatchedMod {
  kind: ItemModKind
  text: string
}

export interface ModMatchResult {
  matched: MatchedMod[]
  /** Lines without a GGG stat, see `explainUnmatchedMod`. */
  unmatched: UnmatchedMod[]
  /** Lines that look like a description. */
  ignored: string[]
}

/** Kinds of mods GGG knows the text for; kinds an explicit filter finds anyway are left out. */
export function statKindsOf(text: string, index: TradeStatIndex): ItemModKind[] {
  const groups = new Set(fittingTradeStats(text, index).flatMap(candidate => candidate.stats.flatMap(stat => [...stat.split(':')[1]!])))
  return (Object.keys(TRADE_STAT_GROUPS) as TradeStatGroupKey[])
    .filter(group => groups.has(group) && !(groups.has('e') && COVERED_BY_EXPLICIT.includes(group)))
    .map(group => KIND_OF_GROUP[group])
}

/** Turns entries of the stat table (`stat_1:er`) into the ids of every kind. */
function originsOf(stats: string[]): StatOrigins {
  const origins: StatOrigins = {}
  for (const group of Object.keys(TRADE_STAT_GROUPS) as TradeStatGroupKey[]) {
    const ids = stats.filter(stat => stat.split(':')[1]!.includes(group)).map(stat => `${TRADE_STAT_GROUPS[group]}.${stat.split(':')[0]}`)
    if (ids.length) origins[KIND_OF_GROUP[group]] = [...new Set(ids)]
  }
  return origins
}

function idsFor(origins: StatOrigins, kind: ItemModKind): string[] {
  const group = KIND_GROUPS[kind].find(key => origins[KIND_OF_GROUP[key]])
  return group ? origins[KIND_OF_GROUP[group]]! : []
}

/** One entry of GGG's list, for searching it by hand. */
export interface TradeStat {
  /** Text of the stat list, `#` = value. */
  text: string
  origins: StatOrigins
  /** Other wordings the game uses for the stat. */
  aliases: string[]
}

export function listTradeStats(file: { stats: TradeStatTable, variants: TradeStatVariants }): TradeStat[] {
  const aliases = new Map<string, string[]>()
  for (const [wording, entries] of Object.entries(file.variants)) {
    for (const { to } of entries) aliases.set(to, [...aliases.get(to) ?? [], wording])
  }
  return Object.entries(file.stats).map(([text, stats]) => ({ text, origins: originsOf(stats), aliases: aliases.get(text) ?? [] }))
}

function matchText(text: string, kind: ItemModKind, index: TradeStatIndex, itemClass: string): MatchedMod | null {
  const numbers = text.match(STAT_NUMBER) ?? []
  const fitting = tradeStatsForClass(fittingTradeStats(text, index), itemClass)
  if (!fitting.length) return null
  // Numbers that are part of the text ("within 2m") are more specific than a value.
  const literals = (candidate: TradeStatCandidate) => candidate.tokens.filter(token => !isStatValue(token)).length
  const most = Math.max(...fitting.map(literals))
  const best = fitting.filter(candidate => literals(candidate) === most)
  const origins = originsOf(best.filter(candidate => !candidate.local).flatMap(candidate => candidate.stats))
  const localOrigins = originsOf(best.filter(candidate => candidate.local).flatMap(candidate => candidate.stats))
  const ids = idsFor(origins, kind)
  const localIds = idsFor(localOrigins, kind)
  if (!ids.length && !localIds.length) return null
  const values = numbers.filter((_, i) => isStatValue(best[0]!.tokens[i]!))
  const { negate = false, value: implied } = best[0]!
  const value = values.length ? values.reduce((sum, entry) => sum + Number(entry), 0) / values.length : implied
  return {
    kind,
    text,
    statText: best[0]!.text,
    rolls: best[0]!.tokens.map(isStatValue),
    ids,
    localIds,
    origins,
    localOrigins,
    value: value !== undefined && negate ? -Math.abs(value) : value,
    decimals: Math.max(0, ...values.map(entry => entry.split('.')[1]?.length ?? 0)),
    inverted: negate || (implied ?? 0) < 0
  }
}

/** Finds the GGG stats of the copied mods; a stat can span several lines, a block can hold several stats. */
export function matchItemMods({ mods, itemClass }: Pick<ParsedItemText, 'mods' | 'itemClass'>, index: TradeStatIndex): ModMatchResult {
  const matched: MatchedMod[] = []
  const unmatched: UnmatchedMod[] = []
  const ignored: string[] = []
  for (const mod of mods) {
    let at = 0
    while (at < mod.lines.length) {
      let found: MatchedMod | null = null
      let length = Math.min(MAX_MOD_LINES, mod.lines.length - at)
      for (; length > 0; length--) {
        found = matchText(mod.lines.slice(at, at + length).join('\n'), mod.kind, index, itemClass)
        if (found) break
      }
      if (found) {
        matched.push(mod.tier === undefined ? found : { ...found, tier: mod.tier })
        at += length
        continue
      }
      const line = mod.lines[at]!
      // Lines without a mark can also be a description or the flavour text of a unique item.
      if (mod.marked || /\d/.test(line)) unmatched.push({ kind: mod.kind, text: line })
      else ignored.push(line)
      at++
    }
  }
  return { matched, unmatched, ignored }
}
