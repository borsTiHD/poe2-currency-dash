import { findFreePlace, findGearTarget, JEWELS, shownPlaces, type GearPlace, type GearSlotId, type GearTarget } from './gearSlots'
import { findSameEntry, gearClassOf, MAX_GEAR_JEWELS, type GearSet, type GearSource } from './gearStore'
import { gearWishSearch } from './gearWish'
import { gearKindOf, itemClassOf } from './itemClasses'
import { canSearch, type ItemEditorState } from './itemEditor'
import { MAX_ITEM_TEXT_LENGTH, parseItemText, type ItemTextProblem, type ParsedItemText } from './itemText'
import type { TradeLinkProblem } from './tradeLinkImport'

export type GearPasteProblem = Exclude<ItemTextProblem, 'empty'> | TradeLinkProblem | 'emptySearch' | 'notGear' | 'jewelsFull'

/** What was pasted: an item of the game, or the search of a GGG Trade link as a wish. */
export type NewGear
  = { kind: 'item', text: string, item: ParsedItemText }
    | { kind: 'wish', search: string, state: ItemEditorState }

/** What happens with it; nothing is changed yet. */
export type GearPaste
  = { kind: 'put', place: GearPlace, gear: NewGear }
  /** The slot is taken: the visitor decides. `options` are all places it fits into. */
    | { kind: 'compare', slot: GearSlotId, options: GearPlace[], gear: NewGear }
  /** A wish that does not say where it belongs. */
    | { kind: 'ask', options: GearPlace[], gear: NewGear }
  /** Already there. `free` = where a second one of it could go, if it really exists twice. */
    | { kind: 'same', place: GearPlace, entryId: string, free?: GearPlace, gear: NewGear }
    | { kind: 'problem', problem: GearPasteProblem, itemClass?: string }
    | { kind: 'empty' }

export function newGearWish(state: ItemEditorState): NewGear {
  return { kind: 'wish', search: gearWishSearch(state), state }
}

export function gearSourceOf(gear: NewGear): GearSource {
  return gear.kind === 'item' ? { kind: 'item', text: gear.text } : { kind: 'wish', search: gear.search }
}

/** Where a wish without an item class goes: the slot that was clicked, else nobody knows. */
function targetOfAnything(options: GearPlace[], isTaken: (slot: GearSlotId) => boolean, picked?: GearSlotId | null): GearTarget | { kind: 'ask' } {
  if (!picked) return { kind: 'ask' }
  return isTaken(picked) ? { kind: 'taken', slot: picked, options: options.filter(place => place !== JEWELS) } : { kind: 'free', place: picked }
}

/** `picked` = slot that was clicked before. */
export function planGear(set: GearSet, gear: NewGear, picked?: GearSlotId | null): GearPaste {
  if (gear.kind === 'wish' && !canSearch(gear.state)) return { kind: 'problem', problem: 'emptySearch' }
  const itemClass = gear.kind === 'item' ? gear.item.itemClass : itemClassOf(gear.state.category) ?? ''
  if (gear.kind === 'item' && !itemClass) return { kind: 'problem', problem: 'unknown' }
  const state = {
    weaponSet: set.weaponSet,
    isTaken: (slot: GearSlotId) => Boolean(set.slots[slot]),
    kindIn: (slot: GearSlotId) => {
      const source = set.slots[slot]?.source
      // A weapon on a wish for one can be the wished one, so it has to ask.
      const isOpen = !source || (source.kind === 'wish' && gear.kind === 'item')
      return isOpen ? undefined : gearKindOf(gearClassOf(source) ?? '')
    }
  }
  const hasRoom = (place?: GearPlace) => place !== JEWELS || set.jewels.length < MAX_GEAR_JEWELS
  const places = shownPlaces(set.weaponSet, state.isTaken).filter(hasRoom)
  const target = itemClass ? findGearTarget(itemClass, { ...state, picked }) : targetOfAnything(places, state.isTaken, picked)
  if (target.kind === 'notGear') return { kind: 'problem', problem: 'notGear', itemClass }
  const same = findSameEntry(set, gearSourceOf(gear))
  // A free slot that was clicked means: one more of it.
  if (same && !(target.kind === 'free' && target.place === picked)) {
    const free = findFreePlace(itemClass, state)
    return { kind: 'same', place: same.place, entryId: same.entry.id, ...(free && hasRoom(free) ? { free } : {}), gear }
  }
  if (target.kind === 'ask') return { kind: 'ask', options: places, gear }
  if (target.kind === 'taken') return { kind: 'compare', slot: target.slot, options: target.options, gear }
  if (!hasRoom(target.place)) return { kind: 'problem', problem: 'jewelsFull' }
  return { kind: 'put', place: target.place, gear }
}

/** Text of an item from the game. Needs nothing that has to load, so items pasted in quick succession never wait. */
export function planGearPaste(set: GearSet, input: string, picked?: GearSlotId | null): GearPaste {
  const text = input.slice(0, MAX_ITEM_TEXT_LENGTH).trim()
  const result = parseItemText(text)
  if (!result.ok) return result.problem === 'empty' ? { kind: 'empty' } : { kind: 'problem', problem: result.problem }
  return planGear(set, { kind: 'item', text, item: result.item }, picked)
}

/** Name to speak of an item: its own one, else with its affixes, else the base type. */
export function gearItemName({ name, magicName, baseType, itemClass }: Pick<ParsedItemText, 'name' | 'magicName' | 'baseType' | 'itemClass'>): string {
  return name ?? magicName ?? baseType ?? itemClass
}
