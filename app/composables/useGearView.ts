import { useGearSearch } from '~/composables/useGearSearch'
import { useGearTexts } from '~/composables/useGearTexts'
import { gearItemName } from '~/utils/gearPaste'
import { BENCH, isShownSlot, JEWELS, weaponSlot, weaponSlotOf, type GearPlace, type GearSlotId, type WeaponSet } from '~/utils/gearSlots'
import { gearNotices, isEditedItem, wishedEntries, wornEntries, type GearEntry, type GearSet, type PlacedEntry } from '~/utils/gearStore'
import { readGearWish } from '~/utils/gearWish'
import { itemClassOf, tradeCategoryOf } from '~/utils/itemClasses'
import { parseItemText, type ItemTextRarity, type ParsedItemText } from '~/utils/itemText'

/** An item or a wish as the slots show it. */
export interface WornItem {
  place: GearPlace | typeof BENCH
  entry: GearEntry
  /** Missing for wishes and when the entry cannot be read here. */
  item?: ParsedItemText
  isWish: boolean
  /** Its text was changed by hand. */
  isEdited: boolean
  /** Empty when it is unknown. */
  itemClass: string
  name: string
  rarity: Exclude<ItemTextRarity, 'other'>
  art?: string
  category: string
}

/** What is open on the right: a slot, also an empty one, a jewel or something from the bench. */
export type GearSelection = { place: GearSlotId } | { jewel: string } | { bench: string }

/**
 * A set as the page shows it, and what of it is open. Changes nothing itself, so it also works for a set of somebody
 * else; `changeWeaponSet` keeps the active weapon set wherever the set comes from.
 */
export function useGearView(gearSet: () => GearSet, changeWeaponSet: (weaponSet: WeaponSet) => void) {
  const { t } = useI18n()
  const { wishName } = useGearTexts()
  const { load: loadArt, artOf } = useItemArt()
  onMounted(loadArt)

  /** Worn items and jewels. */
  const worn = computed(() => wornEntries(gearSet()).map(placed => shownEntry(placed)))
  /** Wishes for the slots and for jewels. */
  const wishes = computed(() => wishedEntries(gearSet()).map(placed => shownEntry(placed, true)))
  /** Items that are not worn at the moment. */
  const benched = computed(() => gearSet().bench.map(entry => shownEntry({ place: BENCH, entry })))
  function shownEntry({ place, entry }: Omit<PlacedEntry, 'place'> & Pick<WornItem, 'place'>, isWish = false): WornItem {
    if (entry.source.kind === 'wish') return wishInPlace(place, entry, entry.source.search)
    const result = parseItemText(entry.source.text)
    const item = result.ok ? result.item : undefined
    const rarity = item && item.rarity !== 'other' ? item.rarity : 'normal'
    return {
      place,
      entry,
      item,
      isWish,
      isEdited: isEditedItem(entry.source),
      itemClass: item?.itemClass ?? '',
      rarity,
      name: item ? gearItemName(item) : t('armoury.unreadable'),
      art: item && artOf({ name: item.name, baseType: item.baseType, rarity }),
      category: tradeCategoryOf(item?.itemClass ?? '') ?? ''
    }
  }
  function wishInPlace(place: WornItem['place'], entry: GearEntry, search: string): WornItem {
    const wish = readGearWish(search)
    // Like on its card.
    const rarity = !wish || wish.rarity === 'any' || wish.rarity === 'nonunique' ? 'rare' : wish.rarity
    return {
      place,
      entry,
      isWish: true,
      isEdited: false,
      itemClass: itemClassOf(wish?.category ?? '') ?? '',
      rarity,
      name: wish ? wishName(wish) : t('armoury.unreadable'),
      art: wish ? artOf({ name: wish.name, baseType: wish.baseType, rarity }) : undefined,
      category: wish?.category ?? ''
    }
  }
  const notices = computed(() => gearNotices(gearSet()))

  // Selection

  const chosen = ref<GearSelection | null>(null)
  const entryOf = (selection: GearSelection) => 'bench' in selection
    ? benched.value.find(({ entry }) => entry.id === selection.bench)
    : 'jewel' in selection
      ? [...worn.value, ...wishes.value].find(({ entry }) => entry.id === selection.jewel)
      : worn.value.find(({ place }) => place === selection.place)
  /** Without a choice the first item is open; a jewel or something from the bench can be gone. */
  const selection = computed<GearSelection | null>(() => {
    const { slots, wishes: wished } = gearSet()
    const isThere = chosen.value && ('place' in chosen.value ? isShownSlot(chosen.value.place, slot => Boolean(slots[slot] ?? wished[slot]?.length)) : entryOf(chosen.value))
    if (isThere) return chosen.value
    const shown = [...worn.value, ...wishes.value].find(({ place }) => place === JEWELS || (place !== BENCH && (weaponSlotOf(place)?.set ?? gearSet().weaponSet) === gearSet().weaponSet))
    return shown ? selectionOf(shown.place, shown.entry.id) : null
  })
  const selected = computed(() => selection.value ? entryOf(selection.value) : undefined)
  const wishAt = (place: GearPlace) => wishes.value.find(wish => wish.place === place)
  /** Wish of the slot that is open, next to what is worn there. */
  const wished = computed(() => selection.value && 'place' in selection.value ? wishAt(selection.value.place) : undefined)

  function selectionOf(place: WornItem['place'], entryId: string): GearSelection {
    if (place === BENCH) return { bench: entryId }
    return place === JEWELS ? { jewel: entryId } : { place }
  }

  function setWeaponSet(weaponSet: WeaponSet) {
    if (gearSet().weaponSet === weaponSet) return
    changeWeaponSet(weaponSet)
    const open = chosen.value && 'place' in chosen.value ? weaponSlotOf(chosen.value.place) : undefined
    if (open) chosen.value = { place: weaponSlot(open.hand, weaponSet) }
  }

  /** Opens a place; weapons of another set make that set the active one. */
  function show(next: GearSelection) {
    const set = 'place' in next ? weaponSlotOf(next.place)?.set : undefined
    if (set) setWeaponSet(set)
    chosen.value = next
  }

  const { search: selectedSearch } = useGearSearch(() => selected.value?.entry.source)
  const { search: wishSearch } = useGearSearch(() => wished.value?.entry.source)
  /** What is open: the item, or a jewel, and the wish of the slot. */
  const entries = computed(() => [
    ...(selected.value ? [{ worn: selected.value, search: selectedSearch.value }] : []),
    ...(wished.value ? [{ worn: wished.value, search: wishSearch.value }] : [])
  ])

  return { worn, wishes, benched, notices, chosen, selection, selected, wished, wishAt, selectionOf, entries, selectedSearch, show, setWeaponSet }
}
