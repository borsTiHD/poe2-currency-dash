import { findGearTarget, JEWELS, type GearPlace, type GearSlotId } from './gearSlots'
import { findSameItem, MAX_GEAR_JEWELS, type GearSet } from './gearStore'
import { MAX_ITEM_TEXT_LENGTH, parseItemText, type ItemTextProblem, type ParsedItemText } from './itemText'
import { isTradeLink } from './tradeLinkImport'

export type GearPasteProblem = Exclude<ItemTextProblem, 'empty'> | 'tradeLink' | 'notGear' | 'jewelsFull'

/** What happens with a pasted text; nothing is changed yet. */
export type GearPaste
  = { kind: 'put', place: GearPlace, text: string, item: ParsedItemText }
  /** The slot is taken: the visitor decides. `options` are all slots it fits into. */
    | { kind: 'compare', slot: GearSlotId, options: GearSlotId[], text: string, item: ParsedItemText }
  /** Already worn, there is nothing to do. */
    | { kind: 'same', place: GearPlace, entryId: string, item: ParsedItemText }
    | { kind: 'problem', problem: GearPasteProblem, itemClass?: string }
    | { kind: 'empty' }

/** `picked` = slot that was clicked before. */
export function planGearPaste(set: GearSet, input: string, picked?: GearSlotId | null): GearPaste {
  const text = input.slice(0, MAX_ITEM_TEXT_LENGTH).trim()
  if (isTradeLink(text)) return { kind: 'problem', problem: 'tradeLink' }
  const result = parseItemText(text)
  if (!result.ok) return result.problem === 'empty' ? { kind: 'empty' } : { kind: 'problem', problem: result.problem }
  const { item } = result
  if (!item.itemClass) return { kind: 'problem', problem: 'unknown' }
  const target = findGearTarget(item.itemClass, { weaponSet: set.weaponSet, picked, isTaken: slot => Boolean(set.slots[slot]) })
  if (target.kind === 'notGear') return { kind: 'problem', problem: 'notGear', itemClass: item.itemClass }
  const same = findSameItem(set, text)
  if (same) return { kind: 'same', place: same.place, entryId: same.entry.id, item }
  if (target.kind === 'taken') return { kind: 'compare', slot: target.slot, options: target.options, text, item }
  if (target.place === JEWELS && set.jewels.length >= MAX_GEAR_JEWELS) return { kind: 'problem', problem: 'jewelsFull' }
  return { kind: 'put', place: target.place, text, item }
}

/** Name to speak of an item: its own one, else with its affixes, else the base type. */
export function gearItemName({ name, magicName, baseType, itemClass }: Pick<ParsedItemText, 'name' | 'magicName' | 'baseType' | 'itemClass'>): string {
  return name ?? magicName ?? baseType ?? itemClass
}
