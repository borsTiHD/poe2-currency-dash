import { fitsPlace, type GearPlace } from './gearSlots'
import { canSearch, emptyEditor, type ItemEditorState } from './itemEditor'
import { editorFromHash, editorToHash, isEditorHash } from './itemEditorLink'
import { ITEM_CLASS_OPTIONS, tradeCategoryOf } from './itemClasses'

/** Far more than a search with every condition needs; files can come from anybody. */
export const MAX_GEAR_SEARCH_LENGTH = 20_000
const MAX_CONDITIONS = 200

/** Search of a wish as it is stored: the conditions only, never an item. */
export function gearWishSearch(state: ItemEditorState): string {
  return editorToHash({ ...state, item: undefined })
}

/**
 * Reads a stored wish; `null` when it is broken or asks for nothing. Without the stat list its modifiers only have
 * their ids, which is enough to know the class, the name and the picture.
 */
export function readGearWish(search: string, list: Parameters<typeof editorFromHash>[1] = null): ItemEditorState | null {
  if (!isEditorHash(search) || search.length > MAX_GEAR_SEARCH_LENGTH || search.split('&').length > MAX_CONDITIONS) return null
  const state = editorFromHash(search, list)
  return state && canSearch(state) ? state : null
}

/**
 * Links with a base type often leave out the item class, which decides the slot. Naming it does not change the search,
 * because GGG Trade is only asked for the class when there is no base type. `classOf` = class of a base type, if known.
 */
export function withClassOfBase(state: ItemEditorState, classOf: (baseType: string) => string | undefined): ItemEditorState {
  const category = tradeCategoryOf(classOf(state.baseType.trim()) ?? '')
  return category && category !== state.category ? { ...state, category } : state
}

/** Start of a wish by hand: the class of the place. Weapons fit several ones, there it is the class of what is worn. */
export function blankWish(place: GearPlace, wornClass = ''): ItemEditorState {
  const fitting = ITEM_CLASS_OPTIONS.filter(({ label }) => fitsPlace(label, place))
  const option = fitting.length === 1 ? fitting[0] : fitting.find(({ label }) => label === wornClass)
  return { ...emptyEditor(), category: option?.value ?? '' }
}
