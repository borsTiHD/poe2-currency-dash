import type { TradeStatCandidate, TradeStatGroupKey, TradeStatIndex, TradeStatTable, TradeStatVariants } from '~~/shared/utils/tradeStats'
import { COVERED_BY_EXPLICIT, STAT_NUMBER, STAT_SCOPE_SUFFIX, TRADE_STAT_GROUPS, fittingTradeStats, isStatValue, tradeStatsForClass } from '~~/shared/utils/tradeStats'
import type { ItemModKind, ItemTextMod, ParsedItemText } from './itemText'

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
  /** Mod text with the values the game shows, so strengthened by quality. */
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
  /** Only when quality strengthens the mod: the value without it, to which the tiers refer, and by how many percent. */
  baseValue?: number
  increase?: number
  decimals: number
  /** Tier named in the item text, 1 = best. */
  tier?: number
  /** The stat list words it the other way round (e.g. increased instead of reduced), so lower values are better. */
  inverted: boolean
}

/** Every value on its own, in the order of `statText`: `Adds 8 to 14 Cold Damage` has two. */
export function modValues({ text, rolls, value, inverted }: MatchedMod): number[] {
  const numbers = (text.match(STAT_NUMBER) ?? []).filter((_, at) => rolls[at]).map(Number)
  if (!numbers.length) return value === undefined ? [] : [value]
  return inverted ? numbers.map(number => -Math.abs(number)) : numbers
}

/** Values in a text of the stat list. GGG leaves out the plus sign the game mostly shows. */
export function writeStat(statText: string, values: number[]): string {
  const rest = [...values]
  const text = statText.replace(STAT_SCOPE_SUFFIX, '')
  const isGain = text.split('#').length === 2 && /^#%? to /.test(text)
  return text.replace(/([+-]?)#/g, (token, sign: string) => {
    const value = rest.shift()
    if (value === undefined) return token
    return value < 0 ? String(value) : `${sign || (isGain && value > 0 ? '+' : '')}${value}`
  })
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

/** Takes over the strengthened values; fixed numbers ("within 2m") stay. */
function withStrengthened(text: string, strengthened: string, rolls: boolean[]): string {
  const numbers = strengthened.match(STAT_NUMBER) ?? []
  let at = -1
  return text.replace(STAT_NUMBER, token => rolls[++at] ? numbers[at] ?? token : token)
}

function matchText(text: string, kind: ItemModKind, index: TradeStatIndex, itemClass: string, strengthened = text): MatchedMod | null {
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
  const rolls = best[0]!.tokens.map(isStatValue)
  const { negate = false, value: implied } = best[0]!
  const valuesOf = (line: string) => (line.match(STAT_NUMBER) ?? []).filter((_, i) => rolls[i])
  const valueOf = (line: string) => {
    const values = valuesOf(line)
    const value = values.length ? values.reduce((sum, entry) => sum + Number(entry), 0) / values.length : implied
    return value !== undefined && negate ? -Math.abs(value) : value
  }
  const shown = withStrengthened(text, strengthened, rolls)
  return {
    kind,
    text: shown,
    statText: best[0]!.text,
    rolls,
    ids,
    localIds,
    origins,
    localOrigins,
    value: valueOf(shown),
    ...(shown === text ? {} : { baseValue: valueOf(text) }),
    decimals: Math.max(0, ...[...valuesOf(text), ...valuesOf(shown)].map(entry => entry.split('.')[1]?.length ?? 0)),
    inverted: negate || (implied ?? 0) < 0
  }
}

/** A mod of the item text, or what the stat list knows as one; `match` is missing for lines it does not know. */
export interface ModPart {
  /** First line in `lines` of the mod, and how many belong to it. */
  at: number
  length: number
  match?: MatchedMod
}

/** Finds out where the stats of a block start and end; one can span several lines, a block can hold several. */
export function splitMod(mod: ItemTextMod, itemClass: string, index: TradeStatIndex): ModPart[] {
  const parts: ModPart[] = []
  for (let at = 0; at < mod.lines.length; at += parts.at(-1)!.length) {
    let match: MatchedMod | null = null
    let length = Math.min(MAX_MOD_LINES, mod.lines.length - at)
    for (; length > 0; length--) {
      const textOf = (lines: string[]) => lines.slice(at, at + length).join('\n')
      match = matchText(textOf(mod.lines), mod.kind, index, itemClass, mod.strengthened && textOf(mod.strengthened))
      if (match) break
    }
    parts.push(match ? { at, length, match } : { at, length: 1 })
  }
  return parts
}

/** Lines without a mark can also be a description or the flavour text of a unique item. */
export const isDescription = (mod: ItemTextMod, line: string): boolean => !mod.marked && !/\d/.test(line)

/** Finds the GGG stats of the copied mods. */
export function matchItemMods({ mods, itemClass }: Pick<ParsedItemText, 'mods' | 'itemClass'>, index: TradeStatIndex): ModMatchResult {
  const matched: MatchedMod[] = []
  const unmatched: UnmatchedMod[] = []
  const ignored: string[] = []
  for (const mod of mods) {
    for (const { at, match } of splitMod(mod, itemClass, index)) {
      const line = mod.lines[at]!
      if (match) {
        matched.push({
          ...match,
          ...(mod.tier === undefined ? {} : { tier: mod.tier }),
          ...(match.baseValue === undefined ? {} : { increase: mod.increase })
        })
      } else if (isDescription(mod, line)) ignored.push(line)
      else unmatched.push({ kind: mod.kind, text: line })
    }
  }
  return { matched, unmatched, ignored }
}
