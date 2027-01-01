import { useArmoury, type ArmouryChange } from '~/composables/useArmoury'
import { useGearSearch } from '~/composables/useGearSearch'
import { useGearTexts } from '~/composables/useGearTexts'
import { useLeftOutTexts } from '~/composables/useLeftOutTexts'
import { useTradeStats } from '~/composables/useTradeStats'
import { slug } from '~~/shared/utils/configEntryId'
import { downloadTextFile, readTextFile } from '~/utils/files'
import { cleanCharacter, type GearCharacter } from '~/utils/gearCharacter'
import { gearItemName, gearSourceOf, newGearWish, planBenched, planGear, planGearPaste, type GearPaste, type GearPick, type NewGear } from '~/utils/gearPaste'
import { BENCH, fitsPlace, GEAR_SLOT_IDS, isShownSlot, JEWELS, weaponSlot, weaponSlotOf, type GearPlace, type GearSlotId, type WeaponSet } from '~/utils/gearSlots'
import type { GearStats } from '~/utils/gearStats'
import {
  addSets,
  benchEntry,
  buildArmouryExport,
  copyGearSet,
  createGearEntry,
  createGearSet,
  createGearWish,
  deleteSet,
  displacedEntries,
  editEntry,
  findBenched,
  fitsGearPlace,
  freeSetName,
  gearNotices,
  isBenchOverfull,
  MAX_GEAR_BENCH,
  MAX_GEAR_FILE_BYTES,
  MAX_GEAR_JEWELS,
  MAX_GEAR_SETS,
  parseArmouryImport,
  putEntry,
  removeEntry,
  replaceSet,
  rivalEntry,
  wearEntry,
  wishedEntries,
  withCharacter,
  wornEntries,
  type ArmouryStore,
  type GearCost,
  type GearEntry,
  type GearExtras,
  type GearRole,
  type GearSet,
  type PlacedEntry,
  type WearTarget
} from '~/utils/gearStore'
import { blankWish, gearWishSearch, readGearWish, withClassOfBase } from '~/utils/gearWish'
import { itemClassOf, tradeCategoryOf } from '~/utils/itemClasses'
import { canSearch, type ItemEditorState } from '~/utils/itemEditor'
import { MAX_ITEM_TEXT_LENGTH, parseItemText, type ItemTextRarity, type ParsedItemText } from '~/utils/itemText'
import { matchWithGame, type ResistanceReadings } from '~/utils/resistances'
import { editorFromTradeQuery, isTradeLink, leftOutOf, readTradeLink, type TradeLinkLeftOut } from '~/utils/tradeLinkImport'

/** An item or a wish as the slots show it. */
export interface WornItem {
  place: GearPlace | typeof BENCH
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

/** What is open on the right: a slot, also an empty one, a jewel or something from the bench. */
export type GearSelection = { place: GearSlotId } | { jewel: string } | { bench: string }

/** Something new that waits for the visitor's decision. */
type OpenDecision = Extract<GearPaste, { kind: 'compare' | 'ask' }> & Pick<WearTarget, 'keepsHands'> & {
  /** Made when it is pasted, or the one from the bench with its note and cost. */
  entry: GearEntry
  leftOut?: TradeLinkLeftOut | null
}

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
  /** Items that are not worn at the moment. */
  const benched = computed(() => gearSet.value.bench.map(entry => shownEntry({ place: BENCH, entry })))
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
  const entryOf = (selection: GearSelection) => 'bench' in selection
    ? benched.value.find(({ entry }) => entry.id === selection.bench)
    : worn.value.find(({ place, entry }) => 'jewel' in selection ? entry.id === selection.jewel : place === selection.place)
  /** Without a choice the first item is open; a jewel or something from the bench can be gone. */
  const selection = computed<GearSelection | null>(() => {
    const { slots, wishes: wished } = gearSet.value
    const isThere = chosen.value && ('place' in chosen.value ? isShownSlot(chosen.value.place, slot => Boolean(slots[slot] ?? wished[slot]?.length)) : entryOf(chosen.value))
    if (isThere) return chosen.value
    const shown = [...worn.value, ...wishes.value].find(({ place }) => place === JEWELS || (place !== BENCH && (weaponSlotOf(place)?.set ?? gearSet.value.weaponSet) === gearSet.value.weaponSet))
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
  const inQuestion = computed(() => decision.value?.kind === 'compare' ? decision.value : null)
  /** What is marked in the gear: while something is open it is the place in question. */
  const marked = computed<GearSelection | null>(() => {
    if (!decision.value) return selection.value
    const { place, jewel } = inQuestion.value ?? {}
    return !place ? null : place === JEWELS ? jewel ? { jewel } : null : { place }
  })
  /** What a new entry would replace: an item and a wish do not get in each other's way. */
  function rivalOf(place: GearSlotId, role: GearRole) {
    const rival = rivalEntry(gearSet.value, place, role)
    return rival && [...worn.value, ...wishes.value].find(({ entry }) => entry.id === rival.id)
  }
  /** Read from the set, so it stays right when something changes meanwhile. */
  const compared = computed(() => {
    const { place, jewel, role } = inQuestion.value ?? {}
    if (!place || !role) return undefined
    return place === JEWELS ? worn.value.find(({ entry }) => entry.id === jewel) : rivalOf(place, role)
  })
  /** The set as it will be, so the comparison shows exactly what the answer does. */
  const decided = computed(() => {
    const current = inQuestion.value
    if (!current) return null
    return current.role === 'wish' ? putEntry(gearSet.value, current.place, current.entry, 'wish') : wearEntry(gearSet.value, current.entry, current)
  })
  /** Item of the other hand that cannot stay next to a two-handed weapon, unless the visitor says it can. */
  const otherHand = computed(() => {
    const current = inQuestion.value
    if (!current || current.role === 'wish' || current.place === JEWELS) return undefined
    const other = displacedEntries(gearSet.value, current.entry.source, { place: current.place }).find(({ id }) => id !== compared.value?.entry.id)
    return other && worn.value.find(({ entry }) => entry.id === other.id)
  })
  const isFromBench = computed(() => gearSet.value.bench.some(({ id }) => id === decision.value?.entry.id))
  /** Wish of the slot, which the new item may fulfil. */
  const decidedWish = computed(() => inQuestion.value?.role === 'worn' ? wishAt(inQuestion.value.place) : undefined)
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

  const nameOfWorn = ({ id }: GearEntry) => worn.value.find(({ entry }) => entry.id === id)?.name ?? ''
  const nameOf = (gear: NewGear) => gear.kind === 'item' ? gearItemName(gear.item) : wishName(gear.state)

  /** What the links of the wishes asked for and is missing here, by entry and until the page is closed. */
  const leftOuts = shallowRef<Record<string, TradeLinkLeftOut>>({})
  function closeLeftOut({ entry }: WornItem) {
    leftOuts.value = Object.fromEntries(Object.entries(leftOuts.value).filter(([id]) => id !== entry.id))
  }

  /** The one from the bench, or a new one. */
  function entryFor(gear: NewGear, role: GearRole): GearEntry {
    const known = role === 'worn' ? findBenched(gearSet.value, gearSourceOf(gear)) : undefined
    // Copied again it can have another price.
    if (known) return gear.kind === 'item' ? { ...known, source: { ...known.source, kind: 'item', text: gear.text } } : known
    return gear.kind === 'item' ? createGearEntry(gear.text) : createGearWish(gear.search)
  }

  /** Why a changed set has no room for everything; nothing is thrown away for it. */
  function roomProblem(next: GearSet): string | null {
    if (isBenchOverfull(next)) return t('armoury.bench.full', { max: MAX_GEAR_BENCH })
    return next.jewels.length > MAX_GEAR_JEWELS ? problemText('jewelsFull') : null
  }

  function putWish(place: GearPlace, gear: NewGear, { entry = entryFor(gear, 'wish'), missing }: { entry?: GearEntry, missing?: TradeLinkLeftOut | null } = {}) {
    const replaced = place === JEWELS ? undefined : rivalOf(place, 'wish')
    if (missing) leftOuts.value = { ...leftOuts.value, [entry.id]: missing }
    const done = change(current => replaceSet(current, putEntry(gearSet.value, place, entry, 'wish')))
    open(selectionOf(place, entry.id))
    const names = { name: nameOf(gear), place: placeName(place), old: replaced?.name ?? '' }
    announce(t(replaced ? 'armoury.toast.replaced' : 'armoury.toast.wished', names), done, missing ? { description: t('armoury.toast.leftOut'), caution: true } : {})
  }

  /** Puts an item on, wherever it comes from; what has to go lies on the bench then. `false` when there is no room for that. */
  function wearNow(entry: GearEntry, name: string, target: WearTarget): boolean {
    const gone = displacedEntries(gearSet.value, entry.source, target).map(nameOfWorn)
    const next = wearEntry(gearSet.value, entry, target)
    const problem = roomProblem(next)
    if (problem) {
      warn(problem, 'armoury-no-room')
      return false
    }
    const done = change(current => replaceSet(current, next))
    open(selectionOf(target.place, entry.id))
    const names = { name, place: placeName(target.place), old: gone.join(', ') }
    announce(t(gone.length ? 'armoury.toast.replaced' : 'armoury.toast.added', names), done, gone.length ? { description: t('armoury.toast.toBench', { names: names.old }, gone.length) } : {})
    return true
  }

  function layOnBench(entry: GearEntry, name: string): boolean {
    const next = benchEntry(gearSet.value, entry)
    const problem = roomProblem(next)
    if (problem) {
      warn(problem, 'armoury-no-room')
      return false
    }
    const done = change(current => replaceSet(current, next))
    open({ bench: entry.id })
    announce(t('armoury.toast.benched', { name }), done)
    return true
  }

  /** The same item can really exist twice, so it is offered but never assumed: mostly it was just pasted again. */
  function announceSame({ place, gear, role, free }: Extract<GearPaste, { kind: 'same' }>) {
    const addAgain = () => {
      const now = planGear(gearSet.value, gear, null, role)
      if (free && now.kind === 'same' && now.free === free) {
        if (role === 'wish') putWish(free, gear)
        else wearNow(entryFor(gear, role), nameOf(gear), { place: free })
      } else warn(t('armoury.toast.sameChanged'))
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
    if (plan.kind === 'put') {
      if (plan.role === 'wish') putWish(plan.place, plan.gear, { missing })
      else wearNow(entryFor(plan.gear, plan.role), nameOf(plan.gear), { place: plan.place })
    } else if (plan.kind === 'same') {
      if (plan.gear.kind === 'item' && decision.value?.gear.kind === 'item') dismiss()
      open(selectionOf(plan.place, plan.entryId))
      flash(plan.entryId)
      announceSame(plan)
    } else ask({ ...plan, entry: entryFor(plan.gear, plan.role), leftOut: missing })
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

  function pickedPlace(): GearPick | null {
    if (!isPicked.value || !chosen.value || 'bench' in chosen.value) return null
    return 'place' in chosen.value ? chosen.value.place : chosen.value
  }

  /** Puts what was pasted where it belongs or asks; items at once, links when they are read. */
  async function take(input: string): Promise<PasteProblem | null> {
    const text = input.slice(0, MAX_ITEM_TEXT_LENGTH)
    const picked = pickedPlace()
    if (!isTradeLink(text)) return follow(awaitsWish.value && wishPlace.value && wishPlace.value !== JEWELS
      ? planGearPaste(gearSet.value, text, wishPlace.value, 'wish')
      : planGearPaste(gearSet.value, text, picked))
    // The slot belongs to this link now, not to what is pasted while it is read.
    isPicked.value = false
    awaitsWish.value = false
    return takeLink(text, typeof picked === 'string' ? picked : null)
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
      putWish(place, current.gear, { entry: current.entry, missing: current.leftOut })
    } else decideNext({ ...current, kind: 'compare', place, keepsHands: false })
  }
  const decideNext = (next: OpenDecision) => {
    decisions.value = [next, ...decisions.value.slice(1)]
  }
  /** Jewel that goes for the new one; without one it is added. */
  function decideJewel(jewel?: string) {
    if (inQuestion.value?.place === JEWELS) decideNext({ ...inQuestion.value, jewel })
  }
  function decideHands(keepsHands: boolean) {
    if (inQuestion.value) decideNext({ ...inQuestion.value, keepsHands })
  }

  /** A click on a slot while a wish asks where it belongs. */
  function answer({ gear }: OpenDecision, place: GearSlotId) {
    if (fitsGearPlace(gearSourceOf(gear), place)) decidePlace(place)
    else warn(t('armoury.ask.wrongPlace', { name: nameOf(gear), place: placeName(place) }), 'armoury-wrong-place')
  }

  const withCost = (entry: GearEntry, cost?: GearCost): GearEntry => cost ? { ...entry, cost } : entry

  function wearDecided(cost?: GearCost) {
    const current = inQuestion.value
    if (!current) return
    if (current.role === 'wish') {
      dismiss()
      putWish(current.place, current.gear, { entry: current.entry, missing: current.leftOut })
    } else if (wearNow(withCost(current.entry, cost), nameOf(current.gear), current)) dismiss()
  }

  /** The new item is kept, but not worn. */
  function benchDecided(cost?: GearCost) {
    const current = inQuestion.value
    if (!current || current.role === 'wish' || isFromBench.value) return
    if (layOnBench(withCost(current.entry, cost), nameOf(current.gear))) dismiss()
  }

  /** Something from the bench next to what is worn there now. */
  function compareBenched({ entry }: WornItem) {
    const plan = planBenched(gearSet.value, entry)
    if (plan.kind === 'problem') return warn(problemText(plan.problem, plan.itemClass))
    ask({ ...plan, entry })
  }
  /** Where something that is not worn would go, and what goes for it. */
  function targetOf({ place, entry, isWish }: WornItem): WearTarget & { place: GearPlace, replaces: string } | undefined {
    if (entry.source.kind === 'wish' || (!isWish && place !== BENCH)) return undefined
    const plan = place === BENCH ? planBenched(gearSet.value, entry) : { kind: 'compare' as const, place, jewel: undefined }
    if (plan.kind !== 'compare') return undefined
    const target = { place: plan.place, ...(plan.jewel ? { jewel: plan.jewel } : {}) }
    return { ...target, replaces: displacedEntries(gearSet.value, entry.source, target).map(nameOfWorn).join(', ') }
  }

  /** An item that was pasted to be worn becomes the wish of the slot instead; another wish there is asked about first. */
  function wishDecided() {
    const current = inQuestion.value
    if (!current || current.role === 'wish' || current.place === JEWELS || isFromBench.value) return
    if (rivalEntry(gearSet.value, current.place, 'wish')) decideNext({ ...current, role: 'wish' })
    else {
      dismiss()
      putWish(current.place, current.gear, { entry: current.entry })
    }
  }

  // Search for an entry

  const { search } = useGearSearch(() => selected.value?.entry.source)
  const { search: wishSearch } = useGearSearch(() => wished.value?.entry.source)
  /** What is open: the item, or a jewel, and the wish of the slot. */
  const shown = computed(() => [
    ...(selected.value ? [{ worn: selected.value, search: search.value }] : []),
    ...(wished.value ? [{ worn: wished.value, search: wishSearch.value }] : [])
  ].map(entry => ({ ...entry, target: targetOf(entry.worn), leftOut: leftOuts.value[entry.worn.entry.id] })))

  /** Place a wish can be added to: an open slot without one, or the jewels while one of them is open. */
  const wishPlace = computed<GearPlace | null>(() => {
    if (!selection.value || 'bench' in selection.value || wished.value) return null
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
    putWish(place, newGearWish(withClassOfBase(state, classOfBase)))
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

  /** The wished item was bought, or something from the bench is worn again. */
  function wear(item: WornItem) {
    const target = targetOf(item)
    if (target) wearNow(item.entry, item.name, target)
  }
  const takeOff = ({ entry, name }: WornItem) => layOnBench(entry, name)

  function remove({ entry, name, place }: WornItem) {
    announce(t('armoury.toast.removed', { name, place: placeName(place) }), change(current => replaceSet(current, removeEntry(gearSet.value, entry.id))))
  }

  function edit({ entry, name }: WornItem, extras: GearExtras) {
    const done = change(current => replaceSet(current, editEntry(gearSet.value, entry.id, extras)))
    announce(t('note' in extras ? 'armoury.toast.note' : 'armoury.toast.cost', { name }), done)
  }

  // Character

  /** A switch or a number, which is changed back as easily. */
  function setCharacter(character: GearCharacter | undefined): ArmouryChange {
    return change(current => replaceSet(current, withCharacter(gearSet.value, character)))
  }
  /** Keeps what the gear and the bonuses do not explain. */
  function matchCharacter(sums: GearStats, readings: ResistanceReadings) {
    announce(t('armoury.toast.matched'), setCharacter(matchWithGame(sums, gearSet.value.character, readings)))
  }
  function clearRest() {
    announce(t('armoury.toast.restCleared'), setCharacter(cleanCharacter({ ...gearSet.value.character, rest: undefined, maximum: undefined })))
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
    store, loaded, unsaved, gearSet, worn, wishes, benched, notices,
    selection, selected, wished, shown, marked, flashed, pick, setWeaponSet,
    decisions, decision, compared, decided, otherHand, isFromBench, decidedWish, takenSlots, take, takePasted, readingLinks,
    decidePlace, decideJewel, decideHands, wearDecided, benchDecided, wishDecided, dismiss,
    compareBenched, wear, takeOff, remove, edit, setCharacter, matchCharacter, clearRest,
    openSearch, awaitsWish, wishPlace, wishStarts, wishProblem, createWish, saveWish, dropWish, dropNewWish, closeLeftOut,
    isFull, openSet, createSet, copySet, renameSet, removeSet, exportSet, exportAll, importFile
  }
}
