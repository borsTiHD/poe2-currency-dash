import { useArmoury, type ArmouryChange } from '~/composables/useArmoury'
import { useGearTexts } from '~/composables/useGearTexts'
import { slug } from '~~/shared/utils/configEntryId'
import { downloadTextFile, readTextFile } from '~/utils/files'
import { gearItemName, planGearPaste, type GearPaste } from '~/utils/gearPaste'
import { isShownSlot, JEWELS, weaponSlot, weaponSlotOf, type GearPlace, type GearSlotId, type WeaponSet } from '~/utils/gearSlots'
import {
  addSets,
  buildArmouryExport,
  copyGearSet,
  createGearEntry,
  createGearSet,
  deleteSet,
  editEntry,
  freeSetName,
  gearNotices,
  MAX_GEAR_FILE_BYTES,
  MAX_GEAR_SETS,
  parseArmouryImport,
  putEntry,
  removeEntry,
  replaceSet,
  wornEntries,
  type ArmouryStore,
  type GearCost,
  type GearEntry,
  type GearExtras,
  type GearSet
} from '~/utils/gearStore'
import { tradeCategoryOf } from '~/utils/itemClasses'
import { parseItemText, type ItemTextRarity, type ParsedItemText } from '~/utils/itemText'

/** A worn item as the slots show it. */
export interface WornItem {
  place: GearPlace
  entry: GearEntry
  /** Missing when the entry cannot be read here. */
  item?: ParsedItemText
  name: string
  rarity: Exclude<ItemTextRarity, 'other'>
  art?: string
  category: string
}

/** What is open on the right: a slot, also an empty one, or a jewel. */
export type GearSelection = { place: GearSlotId } | { jewel: string }

/** Time to read the message and to change one's mind. */
const UNDO_MS = 10_000
/** Older messages go, or they would cover the item while a whole character is pasted. */
const MAX_UNDO_MESSAGES = 2
const FLASH_MS = 1500

export function useArmouryPage() {
  const { t } = useI18n()
  const toast = useToast()
  const { store, loaded, unsaved, gearSet, change } = useArmoury()
  const { placeName, setName, problemText } = useGearTexts()
  const { load: loadArt, artOf } = useItemArt()
  onMounted(loadArt)

  const worn = computed<WornItem[]>(() => wornEntries(gearSet.value).map(({ place, entry }) => {
    const result = entry.source.kind === 'item' ? parseItemText(entry.source.text) : undefined
    const item = result?.ok ? result.item : undefined
    const rarity = item && item.rarity !== 'other' ? item.rarity : 'normal'
    return {
      place,
      entry,
      item,
      rarity,
      name: item ? gearItemName(item) : t('armoury.unreadable'),
      art: item && artOf({ name: item.name, baseType: item.baseType, rarity }),
      category: tradeCategoryOf(item?.itemClass ?? '') ?? ''
    }
  }))
  const notices = computed(() => gearNotices(gearSet.value))

  // Selection

  const chosen = ref<GearSelection | null>(null)
  /** Clicked by the visitor and not just opened after pasting: then the next item goes there first. */
  const isPicked = ref(false)
  const entryOf = (selection: GearSelection) => worn.value.find(({ place, entry }) => 'jewel' in selection ? entry.id === selection.jewel : place === selection.place)
  /** Without a choice the first item is open; a jewel can be gone. */
  const selection = computed<GearSelection | null>(() => {
    const isThere = chosen.value && ('place' in chosen.value ? isShownSlot(chosen.value.place, slot => Boolean(gearSet.value.slots[slot])) : entryOf(chosen.value))
    if (isThere) return chosen.value
    const shown = worn.value.find(({ place }) => place === JEWELS || (weaponSlotOf(place)?.set ?? gearSet.value.weaponSet) === gearSet.value.weaponSet)
    return shown ? selectionOf(shown.place, shown.entry.id) : null
  })
  const selected = computed(() => selection.value ? entryOf(selection.value) : undefined)

  function selectionOf(place: GearPlace, entryId: string): GearSelection {
    return place === JEWELS ? { jewel: entryId } : { place }
  }

  /** Shows a place; weapons of another set make that set the active one. */
  function open(next: GearSelection, picked = false) {
    const set = 'place' in next ? weaponSlotOf(next.place)?.set : undefined
    if (set) setWeaponSet(set)
    chosen.value = next
    isPicked.value = picked
  }

  function pick(next: GearSelection) {
    comparison.value = null
    open(next, true)
  }

  function setWeaponSet(weaponSet: WeaponSet) {
    if (gearSet.value.weaponSet === weaponSet) return
    change(current => replaceSet(current, { ...gearSet.value, weaponSet }))
    const open = chosen.value && 'place' in chosen.value ? weaponSlotOf(chosen.value.place) : undefined
    if (open) chosen.value = { place: weaponSlot(open.hand, weaponSet) }
  }

  /** Entry that lights up for a moment, because the same item was pasted again. */
  const flashed = ref<string | null>(null)
  let flashTimer: ReturnType<typeof setTimeout> | undefined
  function flash(entryId: string) {
    clearTimeout(flashTimer)
    flashed.value = entryId
    flashTimer = setTimeout(() => {
      flashed.value = null
    }, FLASH_MS)
  }
  onBeforeUnmount(() => clearTimeout(flashTimer))

  // Messages

  function warn(title: string) {
    toast.add({ title, color: 'warning', icon: 'i-lucide-triangle-alert' })
  }

  const undoMessages: Array<string | number> = []
  function announce(title: string, { undo }: ArmouryChange, { description, caution = false }: { description?: string, caution?: boolean } = {}) {
    const lost = unsaved.value
    while (undoMessages.length >= MAX_UNDO_MESSAGES) toast.remove(undoMessages.shift()!)
    const { id } = toast.add({
      title,
      description: lost ? t('armoury.unsaved.short') : description,
      color: lost || caution ? 'warning' : 'success',
      icon: lost || caution ? 'i-lucide-triangle-alert' : 'i-lucide-check',
      duration: UNDO_MS,
      actions: [{
        label: t('armoury.undo'),
        icon: 'i-lucide-undo-2',
        color: 'neutral',
        variant: 'outline',
        onClick: () => {
          if (!undo()) warn(t('armoury.undoImpossible'))
        }
      }]
    })
    undoMessages.push(id)
  }

  // Items

  const comparison = shallowRef<Extract<GearPaste, { kind: 'compare' }> | null>(null)
  /** What is marked in the gear: while comparing it is the place in question. */
  const marked = computed<GearSelection | null>(() => comparison.value ? { place: comparison.value.slot } : selection.value)
  /** The worn item is read from the set, so it stays right when something changes meanwhile. */
  const compared = computed(() => comparison.value ? entryOf({ place: comparison.value.slot }) : undefined)

  function put(place: GearPlace, text: string, item: ParsedItemText, cost?: GearCost) {
    const replaced = place === JEWELS ? undefined : entryOf({ place })
    const entry = createGearEntry(text, cost ? { cost } : {})
    const done = change(current => replaceSet(current, putEntry(gearSet.value, place, entry)))
    open(selectionOf(place, entry.id))
    const names = { name: gearItemName(item), place: placeName(place), old: replaced?.name ?? '' }
    announce(t(replaced ? 'armoury.toast.replaced' : 'armoury.toast.added', names), done)
  }

  /** The same item can really exist twice, so it is offered but never assumed: mostly it was just pasted again. */
  function announceSame({ item, place, text, free }: Extract<GearPaste, { kind: 'same' }>) {
    const addAgain = () => {
      const now = planGearPaste(gearSet.value, text)
      if (free && now.kind === 'same' && now.free === free) put(free, text, item)
      else warn(t('armoury.toast.sameChanged'))
    }
    toast.add({
      title: t('armoury.toast.same', { name: gearItemName(item), place: placeName(place) }),
      color: 'info',
      icon: 'i-lucide-info',
      ...(free
        ? { duration: UNDO_MS, actions: [{ label: t('armoury.addAgain', { place: placeName(free) }), icon: 'i-lucide-plus', color: 'neutral', variant: 'outline', onClick: addAgain }] }
        : {})
    })
  }

  /** Puts a pasted item where it belongs or asks. Returns why it did not work, for the text field. */
  function take(text: string): string | null {
    const picked = isPicked.value && chosen.value && 'place' in chosen.value ? chosen.value.place : null
    const plan = planGearPaste(gearSet.value, text, picked)
    if (plan.kind === 'empty') return null
    if (plan.kind === 'problem') return problemText(plan.problem, plan.itemClass)
    if (plan.kind === 'put') put(plan.place, plan.text, plan.item)
    else if (plan.kind === 'compare') comparison.value = plan
    else {
      comparison.value = null
      open(selectionOf(plan.place, plan.entryId))
      flash(plan.entryId)
      announceSame(plan)
    }
    return null
  }

  function takePasted(text: string) {
    const problem = take(text)
    if (problem) warn(problem)
  }

  function compareWith(slot: GearSlotId) {
    if (comparison.value) comparison.value = { ...comparison.value, slot }
  }

  function wearCompared(cost?: GearCost) {
    if (!comparison.value) return
    const { slot, text, item } = comparison.value
    comparison.value = null
    put(slot, text, item, cost)
  }

  function remove({ entry, name, place }: WornItem) {
    announce(t('armoury.toast.removed', { name, place: placeName(place) }), change(current => replaceSet(current, removeEntry(gearSet.value, entry.id))))
  }

  function edit({ entry, name }: WornItem, extras: GearExtras) {
    const done = change(current => replaceSet(current, editEntry(gearSet.value, entry.id, extras)))
    announce(t('note' in extras ? 'armoury.toast.note' : 'armoury.toast.cost', { name }), done)
  }

  // Sets

  function openSet(id: string) {
    comparison.value = null
    chosen.value = null
    isPicked.value = false
    if (store.value.activeSet !== id) change(current => ({ ...current, activeSet: id }))
  }

  function changeSets(title: (store: ArmouryStore) => string, edit: (store: ArmouryStore) => ArmouryStore, options?: { description?: string, caution?: boolean }) {
    comparison.value = null
    chosen.value = null
    isPicked.value = false
    const done = change(edit)
    announce(title(store.value), done, options)
  }

  const takenNames = (except?: string) => store.value.sets.filter(({ id }) => id !== except).map(set => set.name)
  const isFull = computed(() => store.value.sets.length >= MAX_GEAR_SETS)

  function createSet(name: string) {
    changeSets(next => t('armoury.toast.setCreated', { name: setName(next) }), current => addSets(current, [createGearSet(freeSetName(name, takenNames()))]))
  }

  function copySet() {
    const name = freeSetName(t('armoury.sets.copyOf', { name: setName(store.value) }), takenNames())
    changeSets(next => t('armoury.toast.setCreated', { name: setName(next) }), current => addSets(current, [copyGearSet(gearSet.value, name)]))
  }

  function renameSet(name: string) {
    const { id } = gearSet.value
    const free = freeSetName(name, takenNames(id))
    if (free === gearSet.value.name) return
    const done = change(current => replaceSet(current, { ...gearSet.value, name: free }))
    announce(t('armoury.toast.setRenamed', { name: setName(store.value) }), done)
  }

  function removeSet() {
    const name = setName(store.value)
    changeSets(() => t('armoury.toast.setDeleted', { name }), current => deleteSet(current, gearSet.value.id))
  }

  // Files

  function exportSets(sets: GearSet[], name: string) {
    // Sets that were never named would be counted again in the other browser.
    downloadTextFile(`${name}.json`, buildArmouryExport(sets.map(set => ({ ...set, name: setName(store.value, set) }))))
  }
  const exportSet = () => exportSets([gearSet.value], `armoury-${slug(setName(store.value)) || 'set'}`)
  const exportAll = () => exportSets(store.value.sets, 'armoury')

  async function importFile(file: File) {
    const text = await readTextFile(file, { maxBytes: MAX_GEAR_FILE_BYTES })
    const found = text === null ? null : parseArmouryImport(text)
    if (!found) {
      toast.add({ title: t('armoury.import.invalid'), color: 'error', icon: 'i-lucide-circle-x' })
      return
    }
    const taken = takenNames()
    const sets = found.sets.map((set) => {
      const name = freeSetName(set.name, taken)
      taken.push(name)
      return { ...set, name }
    })
    const added = sets.slice(0, MAX_GEAR_SETS - store.value.sets.length)
    if (!added.length) return warn(t('armoury.sets.full', { max: MAX_GEAR_SETS }))
    const notes = [
      added.length < sets.length ? t('armoury.import.setsLeftOut', { count: sets.length - added.length, max: MAX_GEAR_SETS }) : '',
      found.skipped ? t('armoury.import.itemsLeftOut', { count: found.skipped }, found.skipped) : ''
    ].filter(Boolean).join(' ')
    changeSets(
      () => t('armoury.import.done', { count: added.length, names: added.map(set => set.name).join(', ') }, added.length),
      current => addSets(current, added),
      { description: notes || undefined, caution: Boolean(notes) }
    )
  }

  return {
    store, loaded, unsaved, gearSet, worn, notices,
    selection, selected, marked, flashed, pick, setWeaponSet,
    comparison, compared, take, takePasted, compareWith, wearCompared, remove, edit,
    isFull, openSet, createSet, copySet, renameSet, removeSet, exportSet, exportAll, importFile
  }
}
