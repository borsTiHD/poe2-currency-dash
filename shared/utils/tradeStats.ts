/** GGG Trade stat groups in the short form of the committed table. */
export const TRADE_STAT_GROUPS = {
  e: 'explicit',
  i: 'implicit',
  n: 'enchant',
  r: 'rune',
  d: 'desecrated',
  f: 'fractured',
  c: 'crafted',
  s: 'skill',
  l: 'sanctum'
} as const

export type TradeStatGroupKey = keyof typeof TRADE_STAT_GROUPS

/** Stat text (`#` = value) -> stat ids with their groups, e.g. `stat_3299347043:ein`. */
export type TradeStatTable = Record<string, string[]>

/** Another wording of a stat: `Lose # Life per enemy killed` is `Gain # Life per enemy killed` with a negative value. */
export interface TradeStatVariant {
  /** Text of the stat table. */
  to: string
  /** The number of this wording always stands for the opposite sign. */
  negate?: boolean
  /** Value of a wording without a number, e.g. 100 for `Always Poison on Hit`. */
  value?: number
}

export type TradeStatVariants = Record<string, TradeStatVariant[]>

export interface TradeStatFile {
  source: string
  /** RePoE exports of the game's stat descriptions, for the variants. */
  translations: string[]
  updatedAt: string
  stats: TradeStatTable
  variants: TradeStatVariants
}

export const STAT_NUMBER = /[+-]?(?:\d+(?:\.\d+)?|#)/g
/** Additions of GGG's list that the item text does not have. */
export const STAT_SCOPE_SUFFIX = / \((Local|Global|Charm|Flask|Jewel|Gold Piles)\)$/

/** Same key for a stat text and the text of an item: without values, scope, case and spacing. */
export function tradeStatKey(text: string): string {
  return text.replace(STAT_SCOPE_SUFFIX, '').replace(STAT_NUMBER, '#').replace(/\s+/g, ' ').trim().toLowerCase()
}

const GROUP_KEYS = Object.keys(TRADE_STAT_GROUPS) as TradeStatGroupKey[]
/** GGG's `explicit` filters also find these mods, so they are only needed for stats without an explicit entry. */
const COVERED_BY_EXPLICIT: TradeStatGroupKey[] = ['d', 'f', 'c']

/** Turns the answer of `/api/trade2/data/stats` into the compact table of the price check. */
export function buildTradeStatTable(raw: unknown): TradeStatTable {
  const groups = (raw as { result?: unknown } | null)?.result
  if (!Array.isArray(groups)) throw new Error('Unexpected stat list: no result array')
  const byText = new Map<string, Map<string, Set<TradeStatGroupKey>>>()
  for (const group of groups as Array<{ id?: unknown, entries?: unknown }>) {
    const key = GROUP_KEYS.find(k => TRADE_STAT_GROUPS[k] === group.id)
    if (!key || !Array.isArray(group.entries)) continue
    for (const entry of group.entries as Array<{ id?: unknown, text?: unknown }>) {
      if (typeof entry.id !== 'string' || typeof entry.text !== 'string') continue
      const stat = entry.id.slice(entry.id.indexOf('.') + 1)
      const text = entry.text.trim()
      if (!stat || !text) continue
      const stats = byText.get(text) ?? new Map<string, Set<TradeStatGroupKey>>()
      byText.set(text, stats)
      stats.set(stat, (stats.get(stat) ?? new Set()).add(key))
    }
  }
  const table: TradeStatTable = {}
  for (const text of [...byText.keys()].sort()) {
    table[text] = [...byText.get(text)!].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([stat, keys]) => {
      const kept = GROUP_KEYS.filter(key => keys.has(key) && !(keys.has('e') && COVERED_BY_EXPLICIT.includes(key)))
      return `${stat}:${kept.join('')}`
    })
  }
  return table
}

interface StatCondition {
  min?: number | null
  max?: number | null
  negated?: boolean | null
}

interface StatWording {
  condition: StatCondition[]
  index_handlers: string[][]
  string: string
}

const PLACEHOLDER = /\{(\d+)(?::[^}]*)?\}/g

function placeholdersOf(wording: StatWording): number[] {
  return Array.from(wording.string.matchAll(PLACEHOLDER), match => Number(match[1]))
}

/** `{0}% chance to [Poison|Poisoned]` -> `#% chance to Poisoned` */
function wordingText(wording: StatWording): string {
  return wording.string.replace(PLACEHOLDER, '#').replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1').trim()
}

const isNegated = (wording: StatWording, at: number) => wording.index_handlers[at]?.includes('negate') ?? false
const otherHandlers = (wording: StatWording, at: number) => (wording.index_handlers[at] ?? []).filter(handler => handler !== 'negate').join()
const isNegative = (condition?: StatCondition) => typeof condition?.max === 'number' && condition.max < 0

/** The only value a wording without a number can stand for; chances above 100 % read like 100 %. */
function impliedValue(condition?: StatCondition): number | undefined {
  if (!condition || condition.negated) return undefined
  if (typeof condition.min === 'number' && condition.min === condition.max) return condition.min
  if (condition.min === 100) return 100
  return condition.max === -100 ? -100 : undefined
}

/** How the value of `other` becomes the one GGG lists under `listed`; null when the two mean something different. */
function compareWordings(other: StatWording, listed: StatWording): Omit<TradeStatVariant, 'to'> | null {
  const [theirs, ours] = [placeholdersOf(other), placeholdersOf(listed)]
  const values = new Set([...theirs, ...ours])
  const count = Math.max(other.condition.length, listed.condition.length)
  for (let at = 0; at < count; at++) {
    if (!values.has(at) && JSON.stringify(other.condition[at] ?? {}) !== JSON.stringify(listed.condition[at] ?? {})) return null
  }
  if (theirs.join() === ours.join()) {
    if (theirs.some(at => otherHandlers(other, at) !== otherHandlers(listed, at))) return null
    // The condition counts too, because the handler is missing for a few wordings with "reduced".
    const flips = theirs.map(at => isNegated(other, at) !== isNegated(listed, at) || isNegative(other.condition[at]) !== isNegative(listed.condition[at]))
    if (new Set(flips).size > 1) return null
    return flips[0] ? { negate: true } : {}
  }
  if (values.size !== 1) return null
  const at = [...values][0]!
  if (otherHandlers(other, at) || otherHandlers(listed, at)) return null
  if (!theirs.length) {
    const value = impliedValue(other.condition[at])
    return value === undefined ? null : { value: isNegated(listed, at) ? -value : value }
  }
  // GGG lists the wording without a number ("an additional bolt"), but compares the value all the same.
  return ours.length || isNegative(other.condition[at]) || isNegative(listed.condition[at]) ? null : {}
}

/**
 * All other wordings the game has for the stats of the table (plural, "reduced", "Lose", "Always"), from RePoE's
 * stat descriptions. GGG only lists one of them, but the item text shows the one that fits the rolled value.
 */
export function buildTradeStatVariants(table: TradeStatTable, files: unknown[]): TradeStatVariants {
  const listed = new Map<string, string[]>()
  for (const text of Object.keys(table)) {
    const key = tradeStatKey(text)
    listed.set(key, [...(listed.get(key) ?? []), text])
  }
  const variants = new Map<string, TradeStatVariant[]>()
  for (const file of files) {
    if (!Array.isArray(file)) throw new Error('Unexpected stat descriptions: no array')
    for (const { English: wordings = [] } of file as Array<{ English?: StatWording[] }>) {
      const known = wordings.filter(wording => listed.has(tradeStatKey(wordingText(wording))))
      for (const other of wordings) {
        const text = wordingText(other)
        if (listed.has(tradeStatKey(text))) continue
        for (const wording of known) {
          const conversion = compareWordings(other, wording)
          if (!conversion) continue
          const entries = variants.get(text) ?? []
          variants.set(text, entries)
          for (const to of listed.get(tradeStatKey(wordingText(wording)))!) {
            if (!entries.some(entry => entry.to === to)) entries.push({ to, ...conversion })
          }
        }
      }
    }
  }
  return Object.fromEntries([...variants].sort(([a], [b]) => a < b ? -1 : 1))
}
