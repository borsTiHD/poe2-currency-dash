import { findFreePlace, findGearTarget, findWishedSlots, JEWELS, shownPlaces, shownSlotsFor, type GearPlace, type GearSlotId, type GearTarget } from './gearSlots'
import { findSameEntry, gearClassOf, hasJewelRoom, isFormerVersion, rivalEntry, roleOf, wornEntries, type GearEntry, type GearRole, type GearSet, type GearSource } from './gearStore'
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

/** What happens with it; nothing is changed yet. `role` = to be worn or a wish, which also items can be. */
export type GearPaste
  = { kind: 'put', place: GearPlace, gear: NewGear, role: GearRole }
  /**
   * The slot already has something in this role: the visitor decides. `options` are all places it fits into, `jewel`
   * is the one to compare with, because jewels have no places.
   */
    | { kind: 'compare', place: GearPlace, jewel?: string, options: GearPlace[], gear: NewGear, role: GearRole }
  /** A wish that does not say where it belongs, or that fits several slots with items. */
    | { kind: 'ask', options: GearPlace[], gear: NewGear, role: GearRole }
  /** Already there. `free` = where a second one of it could go, if it really exists twice. */
    | { kind: 'same', place: GearPlace, entryId: string, free?: GearPlace, gear: NewGear, role: GearRole }
    | { kind: 'problem', problem: GearPasteProblem, itemClass?: string }
    | { kind: 'empty' }

/** A wish made from an item only keeps the search, so it has no name of its own. */
export function newGearWish({ item: _, ...state }: ItemEditorState): NewGear {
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

/** What was clicked before: a slot, or a jewel. */
export type GearPick = GearSlotId | { jewel: string }

/** What is in the slots, as the rules for the places need it. */
function slotsState(set: GearSet, role: GearRole) {
  return {
    weaponSet: set.weaponSet,
    isTaken: (slot: GearSlotId) => Boolean(rivalEntry(set, slot, role)),
    isUsed: (slot: GearSlotId) => Boolean(set.slots[slot] ?? set.wishes[slot]?.length),
    isWorn: (slot: GearSlotId) => Boolean(set.slots[slot]),
    kindIn: (slot: GearSlotId) => {
      // A wish joins what is worn, an item does not care for wishes.
      const source = (rivalEntry(set, slot, role) ?? set.slots[slot])?.source
      return source && gearKindOf(gearClassOf(source) ?? '')
    }
  }
}

export function planGear(set: GearSet, gear: NewGear, pick?: GearPick | null, role = roleOf(gearSourceOf(gear))): GearPaste {
  if (gear.kind === 'wish' && !canSearch(gear.state)) return { kind: 'problem', problem: 'emptySearch' }
  const itemClass = gear.kind === 'item' ? gear.item.itemClass : itemClassOf(gear.state.category) ?? ''
  if (gear.kind === 'item' && !itemClass) return { kind: 'problem', problem: 'unknown' }
  const state = slotsState(set, role)
  const picked = typeof pick === 'string' ? pick : null
  const hasRoom = (place?: GearPlace) => place !== JEWELS || hasJewelRoom(set, role)
  const places = shownPlaces(set.weaponSet, state.isUsed).filter(hasRoom)
  const target = itemClass ? findGearTarget(itemClass, { ...state, picked }) : targetOfAnything(places, state.isTaken, picked)
  if (target.kind === 'notGear') return { kind: 'problem', problem: 'notGear', itemClass }
  const same = findSameEntry(set, gearSourceOf(gear), role)
  // A free slot that was clicked means: one more of it.
  if (same && !(target.kind === 'free' && target.place === picked)) {
    const free = findFreePlace(itemClass, state)
    return { kind: 'same', place: same.place, entryId: same.entry.id, ...(free && hasRoom(free) ? { free } : {}), gear, role }
  }
  // So does one that only changed in the game: it goes where it is, and not into the next free place.
  const former = role === 'worn' ? wornEntries(set).find(({ entry }) => isFormerVersion(entry.source, gearSourceOf(gear))) : undefined
  if (former && !(target.kind === 'free' && target.place === picked)) {
    const jewel = former.place === JEWELS
    return { kind: 'compare', place: former.place, ...(jewel ? { jewel: former.entry.id } : {}), options: jewel ? [JEWELS] : shownSlotsFor(itemClass, state), gear, role }
  }
  if (target.kind === 'ask') return { kind: 'ask', options: places, gear, role }
  if (target.kind === 'taken') return { kind: 'compare', place: target.slot, options: target.options, gear, role }
  const jewel = role === 'worn' && target.place === JEWELS && pick && typeof pick !== 'string' ? set.jewels.find(({ id }) => id === pick.jewel) : undefined
  if (jewel) return { kind: 'compare', place: JEWELS, jewel: jewel.id, options: [JEWELS], gear, role }
  if (role === 'wish' && target.place !== picked && findWishedSlots(itemClass, state).length) return { kind: 'ask', options: shownSlotsFor(itemClass, state), gear, role }
  if (!hasRoom(target.place)) return { kind: 'problem', problem: 'jewelsFull' }
  return { kind: 'put', place: target.place, gear, role }
}

/** An item from the bench, or a wished jewel, next to what is worn: always a comparison, also with a free place. */
export function planBenched(set: GearSet, { source }: GearEntry, picked?: GearSlotId | null): Extract<GearPaste, { kind: 'compare' | 'problem' }> {
  const result = source.kind === 'item' ? parseItemText(source.text) : undefined
  if (source.kind !== 'item' || !result?.ok) return { kind: 'problem', problem: 'unknown' }
  const { itemClass } = result.item
  const gear: NewGear = { kind: 'item', text: source.text, item: result.item }
  const state = slotsState(set, 'worn')
  const target = findGearTarget(itemClass, { ...state, picked })
  if (target.kind === 'notGear') return { kind: 'problem', problem: 'notGear', itemClass }
  if (target.kind === 'taken') return { kind: 'compare', place: target.slot, options: target.options, gear, role: 'worn' }
  if (target.place !== JEWELS) return { kind: 'compare', place: target.place, options: shownSlotsFor(itemClass, state), gear, role: 'worn' }
  // One more jewel, unless there is no room for it.
  const jewel = hasJewelRoom(set, 'worn') ? undefined : set.jewels[0]?.id
  return { kind: 'compare', place: JEWELS, ...(jewel ? { jewel } : {}), options: [JEWELS], gear, role: 'worn' }
}

/** Text of an item from the game. Needs nothing that has to load, so items pasted in quick succession never wait. */
export function planGearPaste(set: GearSet, input: string, picked?: GearPick | null, role: GearRole = 'worn'): GearPaste {
  const text = input.slice(0, MAX_ITEM_TEXT_LENGTH).trim()
  const result = parseItemText(text)
  if (!result.ok) return result.problem === 'empty' ? { kind: 'empty' } : { kind: 'problem', problem: result.problem }
  return planGear(set, { kind: 'item', text, item: result.item }, picked, role)
}

/** Name to speak of an item: its own one, else with its affixes, else the base type. */
export function gearItemName({ name, magicName, baseType, itemClass }: Pick<ParsedItemText, 'name' | 'magicName' | 'baseType' | 'itemClass'>): string {
  return name ?? magicName ?? baseType ?? itemClass
}
