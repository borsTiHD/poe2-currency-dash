import type { ModLadder, ModTier, ModTierTable } from '~~/shared/utils/modTiers'
import { itemClassOf, itemSlotKind } from './itemClasses'
import { rowLimit, searchedStat, withRowLimit, type ItemEditorRow, type ItemEditorState, type ItemTotalId, type RowSide } from './itemEditor'
import type { ItemModKind } from './itemText'
import type { MatchedMod } from './tradeStatMatch'

/** Stats of the single mods behind the totals; the elemental resistance is a sum of three and has no tiers. */
export const TOTAL_TIER_STATS: Partial<Record<ItemTotalId, string>> = {
  life: 'stat_3299347043',
  mana: 'stat_1050105434',
  energyShield: 'stat_3489782002',
  fireResistance: 'stat_3372524247',
  coldResistance: 'stat_4220027924',
  lightningResistance: 'stat_1671376347',
  chaosResistance: 'stat_2923486259',
  strength: 'stat_4080418644',
  dexterity: 'stat_3261801346',
  intelligence: 'stat_328541901',
  allAttributes: 'stat_1379411836',
  movementSpeed: 'stat_2250533757'
}
/** Kinds of mods that are prefixes or suffixes. */
const AFFIX_KINDS = new Set<ItemModKind>(['explicit', 'crafted', 'fractured', 'desecrated'])

/** Item class the tiers are read for; uniques have their own values. */
export function tierClassOf(state: ItemEditorState): string | undefined {
  return state.rarity === 'unique' ? undefined : itemClassOf(state.category) ?? state.item?.itemClass
}

export function statLadders(ids: string[], itemClass: string | undefined, table: ModTierTable | null): ModLadder[] {
  const stats = itemClass && table && Object.hasOwn(table.classes, itemClass) ? table.classes[itemClass]! : {}
  const indexes = ids.flatMap(id => stats[id.slice(id.indexOf('.') + 1)] ?? [])
  return [...new Set(indexes)].map(index => table!.ladders[index]!)
}

/** Tiers of the mod a row searches; two ladders when prefixes and suffixes share the text. */
export function rowLadders(row: ItemEditorRow, itemClass: string | undefined, table: ModTierTable | null): ModLadder[] {
  if (row.group === 'total') return statLadders([TOTAL_TIER_STATS[row.label as ItemTotalId] ?? ''], itemClass, table)
  if (row.group !== 'mod' || !row.hasValue || !AFFIX_KINDS.has(row.origin ?? 'explicit') || !AFFIX_KINDS.has(row.kind ?? 'explicit')) return []
  return statLadders(row.ids, itemClass, table)
}

/**
 * Tier a value belongs to, 1 = best. Tiers do not know the quality of jewellery, so the value has to be the one
 * without it. `named` = tier in the item text, which only counts when it fits the value (mods with several stats have
 * tiers of their own). Ranges like "Adds # to #" can fit two tiers: then none.
 */
export function tierOfValue(value: number | undefined, ladders: ModLadder[], named?: number): number | undefined {
  if (value === undefined) return undefined
  const fitting = new Set(ladders.flatMap(({ tiers }) => tiers.flatMap(([, weakest, strongest], at) =>
    value >= Math.min(weakest, strongest) && value <= Math.max(weakest, strongest) ? [at + 1] : [])))
  if (named !== undefined) return fitting.has(named) ? named : undefined
  return fitting.size === 1 ? [...fitting][0] : undefined
}

/** Tier of the item's own mod; a sum of several mods has none. */
export function ownTier({ value, baseValue = value, sources, sourceKinds, tier }: ItemEditorRow, ladders: ModLadder[]): number | undefined {
  if (sources.length > 1 || sourceKinds?.some(kind => !AFFIX_KINDS.has(kind))) return undefined
  return tierOfValue(baseValue, ladders, tier)
}

/** Tiers of a mod on the pasted item. */
export function modLadders(mod: MatchedMod, itemClass: string | undefined, table: ModTierTable | null): ModLadder[] {
  if (!itemClass || !AFFIX_KINDS.has(mod.kind)) return []
  return statLadders(searchedStat(mod, itemSlotKind(itemClass)).ids, itemClass, table)
}

/** Stats GGG words the other way round have negative values, of which the lowest is the best. */
const tierSide = ([, weakest]: ModTier): RowSide => weakest < 0 ? 'max' : 'min'

/** Searches this tier or better, at the current slider position. */
export function withTierLimit(row: ItemEditorRow, tier: ModTier, looseness: number): ItemEditorRow {
  return { ...withRowLimit(row, tierSide(tier), tier[1], looseness), selected: true }
}

/** Whether the limit of the row is exactly the start of the tier. */
export function isTierLimit(row: ItemEditorRow, tier: ModTier, looseness: number): boolean {
  return rowLimit(row, tierSide(tier), looseness) === tier[1]
}

/** `140–159` */
export function tierRange([, weakest, strongest]: ModTier, locale: string): string {
  const format = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 2 })
  return weakest === strongest ? format(weakest) : `${format(weakest)}${weakest < 0 ? ' … ' : '–'}${format(strongest)}`
}
