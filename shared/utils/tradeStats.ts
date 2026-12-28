/** GGG Trade stat groups in the short form of the committed table. */
export const TRADE_STAT_GROUPS = {
  e: 'explicit',
  i: 'implicit',
  n: 'enchant',
  r: 'rune',
  d: 'desecrated',
  f: 'fractured',
  c: 'crafted',
  s: 'skill'
} as const

export type TradeStatGroupKey = keyof typeof TRADE_STAT_GROUPS

/** Stat text (`#` = value) -> stat ids with their groups, e.g. `stat_3299347043:ein`. */
export type TradeStatTable = Record<string, string[]>

export interface TradeStatFile {
  source: string
  updatedAt: string
  stats: TradeStatTable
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
