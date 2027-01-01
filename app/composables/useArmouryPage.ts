import { useArmoury, type ArmouryChange } from '~/composables/useArmoury'
import { useGearSearch } from '~/composables/useGearSearch'
import { useGearTexts } from '~/composables/useGearTexts'
import { useLeftOutTexts } from '~/composables/useLeftOutTexts'
import { useTradeStats } from '~/composables/useTradeStats'
import { slug } from '~~/shared/utils/configEntryId'
import { downloadTextFile, readTextFile } from '~/utils/files'
import { gearItemName, gearSourceOf, newGearWish, planGear, planGearPaste, type GearPaste, type NewGear } from '~/utils/gearPaste'
import { fitsPlace, GEAR_SLOT_IDS, isShownSlot, JEWELS, weaponSlot, weaponSlotOf, type GearPlace, type GearSlotId, type WeaponSet } from '~/utils/gearSlots'
import {
  addSets,
  buildArmouryExport,
  copyGearSet,
  createGearEntry,
  createGearSet,
  createGearWish,
  deleteSet,
  editEntry,
  fitsGearPlace,
  freeSetName,
  gearNotices,
  MAX_GEAR_FILE_BYTES,
  MAX_GEAR_JEWELS,
  MAX_GEAR_SETS,
  parseArmouryImport,
  putEntry,
  removeEntry,
  replaceSet,
  rivalEntry,
  wearWish,
  wishedEntries,
  wornEntries,
  type ArmouryStore,
  type GearCost,
  type GearEntry,
  type GearExtras,
  type GearRole,
  type GearSet,
  type PlacedEntry
} from '~/utils/gearStore'
import { blankWish, gearWishSearch, readGearWish, withClassOfBase } from '~/utils/gearWish'
import { itemClassOf, tradeCategoryOf } from '~/utils/itemClasses'
import { canSearch, type ItemEditorState } from '~/utils/itemEditor'
import { MAX_ITEM_TEXT_LENGTH, parseItemText, type ItemTextRarity, type ParsedItemText } from '~/utils/itemText'
import { editorFromTradeQuery, isTradeLink, leftOutOf, readTradeLink, type TradeLinkLeftOut } from '~/utils/tradeLinkImport'

/** An item or a wish as the slots show it. */
export interface WornItem {
  place: GearPlace
  entry: GearEntry
  /** Missing for wishes and when the entry cannot be read here. */
  item?: ParsedItemText
  isWish: boolean
  /** Empty when it is unknown. */
  itemClass: string
  name: string
  rarity: Exclude<ItemTextRarity, 'other'>
  art?: string
  category: string
}

/** What is open on the right: a slot, also an empty one, or a jewel. */
export type GearSelection = { place: GearSlotId } | { jewel: string }

/** Something new that waits for the visitor's decision. */
type OpenDecision = Extract<GearPaste, { kind: 'compare' | 'ask' }> & { leftOut?: TradeLinkLeftOut | null }

/** Starts of a wish without a link: from the item in its place, or by hand. */
export type WishStart = 'item' | 'blank'

/** Why a pasted text did not work. `retry` = the same text can work the next time. */
export interface PasteProblem { text: string, retry?: boolean }

/** Time to read the message and to change one's mind. */
const UNDO_MS = 10_000
/** Older messages go, or they would cover the item while a whole character is pasted. */
const MAX_UNDO_MESSAGES = 2
const FLASH_MS = 1500

export function useArmouryPage() {
  const { t } = useI18n()
  const toast = useToast()
  const { store, loaded, unsaved, gearSet, change } = useArmoury()
  const { placeName, setName, problemText, wishName } = useGearTexts()
  const leftOutTexts = useLeftOutTexts()
  const { load: loadStats } = useTradeStats()
  const { load: loadArt, artOf, classOfBase } = useItemArt()
  onMounted(loadArt)

  /** Worn items and all jewels, also wished ones. */
  const worn = computed(() => wornEntries(gearSet.value).map(placed => shownEntry(placed)))
  /** Wishes of the slots. */
  const wishes = computed(() => wishedEntries(gearSet.value).map(placed => shownEntry(placed, true)))
  function shownEntry({ place, entry }: PlacedEntry, isWish = false): WornItem {
    if (entry.source.kind === 'wish') return wishInPlace(place, entry, entry.source.search)
    const result = parseItemText(entry.source.text)
    const item = result.ok ? result.item : undefined
    const rarity = item && item.rarity !== 'other' ? item.rarity : 'normal'
    return {
      place,
      entry,
      item,
      isWish,
      itemClass: item?.itemClass ?? '',
      rarity,
      name: item ? gearItemName(item) : t('armoury.unreadable'),
      art: item && artOf({ name: item.name, baseType: item.baseType, rarity }),
      category: tradeCategoryOf(item?.itemClass ?? '') ?? ''
    }
  }
  function wishInPlace(place: GearPlace, entry: GearEntry, search: string): WornItem {
    const wish = readGearWish(search)
    // Like on its card.
    const rarity = !wish || wish.rarity === 'any' || wish.rarity === 'nonunique' ? 'rare' : wish.rarity
    return {
      place,
      entry,
      isWish: true,
      itemClass: itemClassOf(wish?.category ?? '') ?? '',
      rarity,
      name: wish ? wishName(wish) : t('armoury.unreadable'),
      art: wish ? artOf({ name: wish.name, baseType: wish.baseType, rarity }) : undefined,
      category: wish?.category ?? ''
    }
  }
  const notices = computed(() => gearNotices(gearSet.value))

  // Selection

  const chosen = ref<GearSelection | null>(null)
  /** Clicked by the visitor and not just opened after pasting: then the next item goes there first. */
  const isPicked = ref(false)
  /** The next item becomes the wish of the open slot, e.g. one a seller has. */
  const awaitsWish = ref(false)
  const entryOf = (selection: GearSelection) => worn.value.find(({ place, entry }) => 'jewel' in selection ? entry.id === selection.jewel : place === selection.place)
  /** Without a choice the first item is open; a jewel can be gone. */
  const selection = computed<GearSelection | null>(() => {
    const { slots, wishes: wished } = gearSet.value
    const isThere = chosen.value && ('place' in chosen.value ? isShownSlot(chosen.value.place, slot => Boolean(slots[slot] ?? wished[slot]?.length)) : entryOf(chosen.value))
    if (isThere) return chosen.value
    const shown = [...worn.value, ...wishes.value].find(({ place }) => place === JEWELS || (weaponSlotOf(place)?.set ?? gearSet.value.weaponSet) === gearSet.value.weaponSet)
    return shown ? selectionOf(shown.place, shown.entry.id) : null
  })
  const selected = computed(() => selection.value ? entryOf(selection.value) : undefined)
  const wishAt = (place: GearPlace) => wishes.value.find(wish => wish.place === place)
  /** Wish of the slot that is open, next to what is worn there. */
  const wished = computed(() => selection.value && 'place' in selection.value ? wishAt(selection.value.place) : undefined)

  function selectionOf(place: GearPlace, entryId: string): GearSelection {
    return place === JEWELS ? { jewel: entryId } : { place }
  }

  /** Shows a place; weapons of another set make that set the active one. */
  function open(next: GearSelection, picked = false) {
    const set = 'place' in next ? weaponSlotOf(next.place)?.set : undefined
    if (set) setWeaponSet(set)
    chosen.value = next
    isPicked.value = picked
    awaitsWish.value = false
  }

  function pick(next: GearSelection) {
    // While a wish asks where it belongs, a slot is the answer.
    if (decision.value?.kind === 'ask' && 'place' in next) return answer(decision.value, next.place)
    dismiss()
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

  /** With an id, repeated messages become one. */
  function warn(title: string, id?: string) {
    toast.add({ ...(id ? { id } : {}), title, color: 'warning', icon: 'i-lucide-triangle-alert' })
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

  /**
   * What waits for a decision, the first one is shown. A wish stays until it is decided, because several links can be
   * pasted in a row; an item only gives way to the next item, as the visitor just looks at that instead.
   */
  const decisions = shallowRef<OpenDecision[]>([])
  const decision = computed(() => decisions.value[0] ?? null)
  const placeInQuestion = computed(() => decision.value?.kind === 'compare' ? decision.value.slot : null)
  /** What is marked in the gear: while something is open it is the place in question. */
  const marked = computed<GearSelection | null>(() => decision.value ? placeInQuestion.value && { place: placeInQuestion.value } : selection.value)
  /** What a new entry would replace: an item and a wish do not get in each other's way. */
  function rivalOf(place: GearSlotId, role: GearRole) {
    const rival = rivalEntry(gearSet.value, place, role)
    return rival && [...worn.value, ...wishes.value].find(({ entry }) => entry.id === rival.id)
  }
  /** Read from the set, so it stays right when something changes meanwhile. */
  const compared = computed(() => placeInQuestion.value && decision.value ? rivalOf(placeInQuestion.value, decision.value.role) : undefined)
  /** Slots where the decision would replace something. */
  const takenSlots = computed(() => GEAR_SLOT_IDS.filter(slot => decision.value && rivalEntry(gearSet.value, slot, decision.value.role)))

  function ask(next: OpenDecision) {
    decisions.value = next.gear.kind === 'wish'
      ? [...decisions.value, next]
      : [next, ...decisions.value.filter(({ gear }) => gear.kind === 'wish')]
  }
  /** Closes what is shown; another wish can still wait behind it. */
  function dismiss() {
    decisions.value = decisions.value.slice(1)
  }

  const nameOf = (gear: NewGear) => gear.kind === 'item' ? gearItemName(gear.item) : wishName(gear.state)

  /** What the links of the wishes asked for and is missing here, by entry and until the page is closed. */
  const leftOuts = shallowRef<Record<string, TradeLinkLeftOut>>({})
  function closeLeftOut({ entry }: WornItem) {
    leftOuts.value = Object.fromEntries(Object.entries(leftOuts.value).filter(([id]) => id !== entry.id))
  }

  function put(place: GearPlace, gear: NewGear, role: GearRole, { cost, missing }: { cost?: GearCost, missing?: TradeLinkLeftOut | null } = {}) {
    const replaced = place === JEWELS ? undefined : rivalOf(place, role)
    const extras = cost ? { cost } : {}
    const entry = gear.kind === 'item' ? createGearEntry(gear.text, extras) : createGearWish(gear.search, extras)
    if (missing) leftOuts.value = { ...leftOuts.value, [entry.id]: missing }
    const done = change(current => replaceSet(current, putEntry(gearSet.value, place, entry, role)))
    open(selectionOf(place, entry.id))
    const names = { name: nameOf(gear), place: placeName(place), old: replaced?.name ?? '' }
    const title = t(replaced ? 'armoury.toast.replaced' : role === 'wish' ? 'armoury.toast.wished' : 'armoury.toast.added', names)
    announce(title, done, missing ? { description: t('armoury.toast.leftOut'), caution: true } : {})
  }

  /** The same item can really exist twice, so it is offered but never assumed: mostly it was just pasted again. */
  function announceSame({ place, gear, role, free }: Extract<GearPaste, { kind: 'same' }>) {
    const addAgain = () => {
      const now = planGear(gearSet.value, gear, null, role)
      if (free && now.kind === 'same' && now.free === free) put(free, gear, role)
      else warn(t('armoury.toast.sameChanged'))
    }
    toast.add({
      title: t('armoury.toast.same', { name: nameOf(gear), place: placeName(place) }),
      color: 'info',
      icon: 'i-lucide-info',
      ...(free
        ? { duration: UNDO_MS, actions: [{ label: t('armoury.addAgain', { place: placeName(free) }), icon: 'i-lucide-plus', color: 'neutral', variant: 'outline', onClick: addAgain }] }
        : {})
    })
  }

  function follow(plan: GearPaste, missing: TradeLinkLeftOut | null = null): PasteProblem | null {
    if (plan.kind === 'empty') return null
    if (plan.kind === 'problem') return { text: problemText(plan.problem, plan.itemClass) }
    if (plan.kind === 'put') put(plan.place, plan.gear, plan.role, { missing })
    else if (plan.kind === 'same') {
      if (plan.gear.kind === 'item' && decision.value?.gear.kind === 'item') dismiss()
      open(selectionOf(plan.place, plan.entryId))
      flash(plan.entryId)
      announceSame(plan)
    } else ask({ ...plan, leftOut: missing })
    return null
  }

  /** Links that are still read: their modifiers need a list, which can take a moment to load. */
  const readingLinks = ref(0)

  /** Every link is read on its own and placed when it is done, so nothing pasted meanwhile gets lost. */
  async function takeLink(text: string, picked: GearSlotId | null): Promise<PasteProblem | null> {
    readingLinks.value++
    try {
      const link = await readTradeLink(text)
      if (!link.ok) return { text: problemText(link.problem) }
      const [list] = await Promise.all([loadStats(), loadArt()])
      if (!list) return { text: t('itemEditor.statsFailed'), retry: true }
      const search = editorFromTradeQuery(link.query, list.stats)
      const missing = leftOutOf(search)
      const problem = follow(planGear(gearSet.value, newGearWish(withClassOfBase(search.state, classOfBase)), picked), missing)
      return problem && { text: [problem.text, ...(missing ? leftOutTexts(missing) : [])].join(' ') }
    } finally {
      readingLinks.value--
    }
  }

  /** Puts what was pasted where it belongs or asks; items at once, links when they are read. */
  async function take(input: string): Promise<PasteProblem | null> {
    const text = input.slice(0, MAX_ITEM_TEXT_LENGTH)
    const picked = isPicked.value && chosen.value && 'place' in chosen.value ? chosen.value.place : null
    if (!isTradeLink(text)) return follow(awaitsWish.value && wishPlace.value && wishPlace.value !== JEWELS
      ? planGearPaste(gearSet.value, text, wishPlace.value, 'wish')
      : planGearPaste(gearSet.value, text, picked))
    // The slot belongs to this link now, not to what is pasted while it is read.
    isPicked.value = false
    awaitsWish.value = false
    return takeLink(text, picked)
  }

  async function takePasted(text: string) {
    if (openSearch.value) {
      if (isTradeLink(text) || parseItemText(text).ok) warn(t('armoury.search.pasteBlocked'), 'armoury-paste-blocked')
      return
    }
    const problem = await take(text)
    if (!problem) return
    toast.add({
      title: problem.text,
      color: 'warning',
      icon: 'i-lucide-triangle-alert',
      ...(problem.retry ? { duration: UNDO_MS, actions: [{ label: t('itemEditor.retry'), color: 'neutral', variant: 'outline', onClick: () => void takePasted(text) }] } : {})
    })
  }

  /** Another place for what is open. A wish that only asked for its place goes there at once when it is free. */
  function decidePlace(place: GearPlace) {
    const current = decision.value
    if (!current) return
    if (place === JEWELS || (current.kind === 'ask' && !takenSlots.value.includes(place))) {
      dismiss()
      put(place, current.gear, current.role, { missing: current.leftOut })
    } else {
      decisions.value = [{ ...current, kind: 'compare', slot: place }, ...decisions.value.slice(1)]
    }
  }

  /** A click on a slot while a wish asks where it belongs. */
  function answer({ gear }: OpenDecision, place: GearSlotId) {
    if (fitsGearPlace(gearSourceOf(gear), place)) decidePlace(place)
    else warn(t('armoury.ask.wrongPlace', { name: nameOf(gear), place: placeName(place) }), 'armoury-wrong-place')
  }

  function wearDecided(cost?: GearCost) {
    const current = decision.value
    if (current?.kind !== 'compare') return
    dismiss()
    put(current.slot, current.gear, current.role, { cost, missing: current.leftOut })
  }

  /** An item that was pasted to be worn becomes the wish of the slot instead; another wish there is asked about first. */
  function wishDecided() {
    const current = decision.value
    if (current?.kind !== 'compare' || current.role === 'wish') return
    const next: OpenDecision = { ...current, role: 'wish' }
    if (rivalEntry(gearSet.value, current.slot, 'wish')) decisions.value = [next, ...decisions.value.slice(1)]
    else {
      dismiss()
      put(current.slot, current.gear, 'wish')
    }
  }

  // Search for an entry

  const { search } = useGearSearch(() => selected.value?.entry.source)
  const { search: wishSearch } = useGearSearch(() => wished.value?.entry.source)
  /** What is open: the item, or a jewel, and the wish of the slot. */
  const shown = computed(() => [
    ...(selected.value ? [{ worn: selected.value, search: search.value }] : []),
    ...(wished.value ? [{ worn: wished.value, search: wishSearch.value }] : [])
  ].map(entry => ({ ...entry, leftOut: leftOuts.value[entry.worn.entry.id] })))

  /** Place a wish can be added to: an open slot without one, or the jewels while one of them is open. */
  const wishPlace = computed<GearPlace | null>(() => {
    if (!selection.value || wished.value) return null
    if ('place' in selection.value) return selection.value.place
    return selected.value?.isWish ? null : JEWELS
  })
  /** What a new wish can start with. */
  const wishStarts = computed<Partial<Record<WishStart, ItemEditorState>>>(() => wishPlace.value
    ? { ...(selected.value && search.value ? { item: search.value } : {}), blank: blankWish(wishPlace.value, selected.value?.itemClass) }
    : {})

  /** Search in the side panel, by entry or by the start of a new wish; it ends with them. */
  const searched = ref<string | null>(null)
  const openSearch = computed({
    get: () => !decision.value && searched.value !== null && (shown.value.some(({ worn }) => worn.entry.id === searched.value) || searched.value in wishStarts.value) ? searched.value : null,
    set: (key: string | null) => {
      searched.value = key
    }
  })

  /** Why a wish cannot be in this place. */
  function wishProblem(place: GearPlace, state: ItemEditorState): string | null {
    if (!canSearch(state)) return t('armoury.search.needsCondition')
    const itemClass = itemClassOf(withClassOfBase(state, classOfBase).category)
    if (!itemClass || fitsPlace(itemClass, place)) return null
    return t('armoury.search.wrongPlace', { itemClass, place: placeName(place) })
  }

  function createWish(place: GearPlace, state: ItemEditorState) {
    if (place !== JEWELS && rivalEntry(gearSet.value, place, 'wish')) return warn(t('armoury.toast.sameChanged'))
    if (place === JEWELS && gearSet.value.jewels.length >= MAX_GEAR_JEWELS) return warn(problemText('jewelsFull'))
    put(place, newGearWish(withClassOfBase(state, classOfBase)), 'wish')
  }

  function saveWish({ entry, name }: WornItem, state: ItemEditorState) {
    if (![...worn.value, ...wishes.value].some(other => other.entry.id === entry.id)) return warn(t('armoury.toast.sameChanged'))
    const source = { kind: 'wish' as const, search: gearWishSearch(withClassOfBase(state, classOfBase)) }
    const done = change(current => replaceSet(current, editEntry(gearSet.value, entry.id, { source })))
    announce(t(entry.source.kind === 'item' ? 'armoury.toast.wishedItemChanged' : 'armoury.toast.wishSaved', { name }), done)
  }

  /** Closing the panel by mistake must not cost the changes. */
  const dropWish = (item: WornItem, state: ItemEditorState) => offerToSave(item.name, () => saveWish(item, state))
  function dropNewWish(place: GearPlace, state: ItemEditorState) {
    const { id } = gearSet.value
    offerToSave(placeName(place), () => gearSet.value.id === id ? createWish(place, state) : warn(t('armoury.toast.sameChanged')))
  }
  function offerToSave(name: string, save: () => void) {
    toast.add({
      title: t('armoury.search.dropped', { name }),
      color: 'warning',
      icon: 'i-lucide-triangle-alert',
      duration: UNDO_MS,
      actions: [{ label: t('armoury.search.save'), icon: 'i-lucide-save', color: 'neutral', variant: 'outline', onClick: save }]
    })
  }

  /** The wished item was bought. */
  function wear({ entry, name, place }: WornItem) {
    const old = place === JEWELS ? undefined : rivalOf(place, 'worn')?.name
    const done = change(current => replaceSet(current, wearWish(gearSet.value, entry.id)))
    open(selectionOf(place, entry.id))
    announce(t(old ? 'armoury.toast.replaced' : 'armoury.toast.added', { name, place: placeName(place), old: old ?? '' }), done)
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
    decisions.value = []
    chosen.value = null
    isPicked.value = false
    awaitsWish.value = false
    if (store.value.activeSet !== id) change(current => ({ ...current, activeSet: id }))
  }

  function changeSets(title: (store: ArmouryStore) => string, edit: (store: ArmouryStore) => ArmouryStore, options?: { description?: string, caution?: boolean }) {
    decisions.value = []
    chosen.value = null
    isPicked.value = false
    awaitsWish.value = false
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
    store, loaded, unsaved, gearSet, worn, wishes, notices,
    selection, selected, wished, shown, marked, flashed, pick, setWeaponSet,
    decisions, decision, compared, takenSlots, take, takePasted, readingLinks, decidePlace, wearDecided, wishDecided, dismiss, wear, remove, edit,
    openSearch, awaitsWish, wishPlace, wishStarts, wishProblem, createWish, saveWish, dropWish, dropNewWish, closeLeftOut,
    isFull, openSet, createSet, copySet, renameSet, removeSet, exportSet, exportAll, importFile
  }
}
