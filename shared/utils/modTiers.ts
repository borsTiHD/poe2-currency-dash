import { fittingTradeStats, isStatValue, STAT_NUMBER, tradeStatsForClass, type TradeStatCandidate, type TradeStatIndex } from './tradeStats.ts'

/** Required item level, weakest and strongest value as GGG Trade compares them (mean of ranges, sign of the listed wording). */
export type ModTier = [level: number, weakest: number, strongest: number]
export type ModAffix = 'prefix' | 'suffix'

/** All tiers of one mod, best first, so the first one is T1 like in the game. */
export interface ModLadder {
  affix: ModAffix
  tiers: ModTier[]
}

export interface ModTierTable {
  /** Shared by all item classes with the same tiers. */
  ladders: ModLadder[]
  /** Item class of the item text -> stat id without its group (`stat_3299347043`) -> indexes in `ladders`, more than one when prefixes and suffixes share the text. */
  classes: Record<string, Record<string, number[]>>
}

export interface ModTierFile extends ModTierTable {
  source: string
  updatedAt: string
}

/** The parts of the RePoE exports used here. */
export interface RepoeMod {
  required_level: number
  text?: string | null
  stats: Array<{ id: string }>
}
/** Item class -> tags of its base types -> kind of mod -> mod family -> mod ids. */
export type RepoeModsByBase = Record<string, Record<string, { mods: Record<string, Record<string, Record<string, unknown>>> }>>

/** Item classes of the price check without waystones and relics, whose values depend on the tier or size of the item. */
export const TIER_ITEM_CLASSES = [
  'Claws', 'Daggers', 'One Hand Swords', 'One Hand Axes', 'One Hand Maces', 'Spears', 'Flails', 'Two Hand Swords', 'Two Hand Axes',
  'Two Hand Maces', 'Quarterstaves', 'Talismans', 'Bows', 'Crossbows', 'Wands', 'Sceptres', 'Staves', 'Traps', 'Helmets', 'Body Armours',
  'Gloves', 'Boots', 'Quivers', 'Tower Shields', 'Targes', 'Crest Shields', 'Foci', 'Bucklers', 'Amulets', 'Belts', 'Rings', 'Jewels',
  'Life Flasks', 'Mana Flasks', 'Charms', 'Tablet'
]
const AFFIXES: ModAffix[] = ['prefix', 'suffix']
/** Groups of GGG's list prefixes and suffixes are searched in. */
const AFFIX_GROUPS = /[edfc]/
const MAX_MOD_LINES = 4
/** GGG lists "an additional bolt" without a number and compares it as 1. */
const ONE_MORE = /\ban additional\b/i
const RANGE = /\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g

interface StatRange {
  ids: string[]
  weakest: number
  strongest: number
}

function valueOf(text: string, candidate: TradeStatCandidate): number | undefined {
  const values = (text.match(STAT_NUMBER) ?? []).filter((_, at) => isStatValue(candidate.tokens[at]!)).map(Number)
  const value = values.length ? values.reduce((sum, entry) => sum + entry, 0) / values.length : candidate.value ?? (ONE_MORE.test(text) ? 1 : undefined)
  return value !== undefined && candidate.negate ? -Math.abs(value) : value
}

function rangeOf(lines: string[], local: boolean, itemClass: string, index: TradeStatIndex): StatRange | null {
  const [low, high] = [lines.join('\n').replace(RANGE, '$1'), lines.join('\n').replace(RANGE, '$2')]
  const found = tradeStatsForClass(fittingTradeStats(low, index), itemClass)
    .filter(({ stats }) => stats.some(stat => AFFIX_GROUPS.test(stat.split(':')[1]!)))
  const scoped = found.filter(candidate => candidate.local === local)
  const candidates = scoped.length ? scoped : found
  const [first] = candidates
  const values = first && [valueOf(low, first), valueOf(high, first)]
  if (!values || values[0] === undefined || values[1] === undefined) return null
  const [weakest, strongest] = (values as number[]).sort((a, b) => Math.abs(a) - Math.abs(b))
  const ids = candidates.flatMap(({ stats }) => stats.filter(stat => AFFIX_GROUPS.test(stat.split(':')[1]!)).map(stat => stat.split(':')[0]!))
  return { ids: [...new Set(ids)], weakest: weakest!, strongest: strongest! }
}

/** Values of a mod per stat GGG can search; null when a line is not listed. */
export function modStatRanges(mod: RepoeMod, itemClass: string, index: TradeStatIndex): StatRange[] | null {
  const lines = (mod.text ?? '').replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1').split('\n').map(line => line.trim()).filter(Boolean)
  const local = mod.stats.some(({ id }) => id.startsWith('local_'))
  const ranges: StatRange[] = []
  for (let at = 0; at < lines.length;) {
    let length = Math.min(MAX_MOD_LINES, lines.length - at)
    let range: StatRange | null = null
    for (; length > 0 && !range; length--) range = rangeOf(lines.slice(at, at + length), local, itemClass, index)
    if (!range) return null
    ranges.push(range)
    at += length + 1
  }
  return ranges
}

/**
 * Tiers per item class and stat. Mods with several stats ("increased Armour" and Life) have lower values than the mod with
 * the stat alone, so they only count where there is no such mod.
 */
export function buildModTiers(mods: Record<string, RepoeMod>, byBase: RepoeModsByBase, index: TradeStatIndex) {
  const ladders = new Map<string, number>()
  const classes: ModTierTable['classes'] = {}
  /** Mods GGG has no stat for, for the script's report. */
  const unlisted = new Set<string>()

  for (const itemClass of TIER_ITEM_CLASSES) {
    const families = new Map<string, { affix: ModAffix, ids: Set<string> }>()
    for (const { mods: groups } of Object.values(byBase[itemClass] ?? {})) {
      for (const affix of AFFIXES) {
        for (const [name, entries] of Object.entries(groups[affix] ?? {})) {
          const family = families.get(`${affix}.${name}`) ?? { affix, ids: new Set<string>() }
          families.set(`${affix}.${name}`, family)
          for (const id of Object.keys(entries)) family.ids.add(id)
        }
      }
    }

    const found = new Map<string, Array<{ single: boolean, ladder: ModLadder }>>()
    for (const [name, { affix, ids }] of families) {
      const tiers = new Map<string, { single: boolean, tiers: Map<string, ModTier> }>()
      for (const id of ids) {
        const mod = mods[id]
        if (!mod) continue
        const ranges = modStatRanges(mod, itemClass, index)
        if (!ranges) unlisted.add(`${itemClass} ${name}: ${mod.text}`)
        for (const range of ranges ?? []) {
          for (const stat of range.ids) {
            const single = ranges!.length === 1
            const key = `${stat} ${single}`
            const entry = tiers.get(key) ?? { single, tiers: new Map<string, ModTier>() }
            tiers.set(key, entry)
            // The same tier can exist once per kind of base type.
            entry.tiers.set(`${range.weakest} ${range.strongest}`, [mod.required_level, range.weakest, range.strongest])
          }
        }
      }
      for (const [key, entry] of tiers) {
        const stat = key.split(' ')[0]!
        const ladder = { affix, tiers: [...entry.tiers.values()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]) || b[0] - a[0]) }
        found.set(stat, [...found.get(stat) ?? [], { single: entry.single, ladder }])
      }
    }

    const table: Record<string, number[]> = {}
    for (const [stat, options] of [...found].sort(([a], [b]) => a < b ? -1 : 1)) {
      const single = options.filter(option => option.single)
      const usable = single.length ? single : options
      table[stat] = [...new Set(usable.map(({ ladder }) => {
        const key = JSON.stringify(ladder)
        if (!ladders.has(key)) ladders.set(key, ladders.size)
        return ladders.get(key)!
      }))]
    }
    if (Object.keys(table).length) classes[itemClass] = table
  }
  return { table: { ladders: [...ladders.keys()].map(key => JSON.parse(key) as ModLadder), classes }, unlisted: [...unlisted] }
}

/** Table by class and stat, to compare two of them. */
export function tiersByStat({ ladders, classes }: ModTierTable): Record<string, ModLadder[]> {
  return Object.fromEntries(Object.entries(classes).flatMap(([itemClass, stats]) =>
    Object.entries(stats).map(([stat, indexes]) => [`${itemClass} ${stat}`, indexes.map(index => ladders[index]!)])))
}
