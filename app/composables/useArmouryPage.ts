import { useArmoury, type ArmouryChange } from '~/composables/useArmoury'
import { useGearTexts } from '~/composables/useGearTexts'
import { useGearView, type GearSelection, type WornItem } from '~/composables/useGearView'
import { useLeftOutTexts } from '~/composables/useLeftOutTexts'
import { useTradeStats } from '~/composables/useTradeStats'
import { slug } from '~~/shared/utils/configEntryId'
import { downloadTextFile, readTextFile } from '~/utils/files'
import { cleanCharacter, type GearCharacter } from '~/utils/gearCharacter'
import { gearItemName, gearSourceOf, newGearWish, planBenched, planGear, planGearPaste, type GearPaste, type GearPick, type NewGear } from '~/utils/gearPaste'
import { sharedGearSet, type ShareOptions } from '~/utils/gearShare'
import { BENCH, fitsPlace, GEAR_SLOT_IDS, JEWELS, type GearPlace, type GearSlotId } from '~/utils/gearSlots'
import { matchGame, type GameReadings } from '~/utils/gearAttributes'
import type { ReadGear } from '~/utils/gearStats'
import {
  addSets,
  benchEntry,
  buildArmouryExport,
  copyGearSet,
  createGearEntry,
  createGearSet,
  createGearWish,
  allEntries,
  cleanCost,
  deleteSet,
  displacedEntries,
  editEntry,
  findBenched,
  fitsGearPlace,
  freeSetName,
  isBenchOverfull,
  isEditedItem,
  isFormerVersion,
  isItemBefore,
  isJewelsOverfull,
  MAX_GEAR_BENCH,
  MAX_GEAR_FILE_BYTES,
  MAX_GEAR_SETS,
  parseArmouryImport,
  removeEntry,
  replaceSet,
  rivalEntry,
  wearEntry,
  wishedEntries,
  wishEntry,
  wornEntries,
  withCharacter,
  withExtrasOf,
  withItemText,
  withOriginalText,
  type ArmouryStore,
  type GearCost,
  type GearEntry,
  type GearExtras,
  type GearRole,
  type GearSet,
  type GearSource,
  type GivenGearSet,
  type ItemSource,
  type WearTarget
} from '~/utils/gearStore'
import { blankWish, gearWishSearch, withClassOfBase } from '~/utils/gearWish'
import { itemClassOf } from '~/utils/itemClasses'
import { canSearch, type ItemEditorState } from '~/utils/itemEditor'
import { MAX_ITEM_TEXT_LENGTH, parseItemText } from '~/utils/itemText'
import { editorFromTradeQuery, isTradeLink, leftOutOf, readTradeLink, type TradeLinkLeftOut } from '~/utils/tradeLinkImport'

/** Something new that waits for the visitor's decision. */
type OpenDecision = Extract<GearPaste, { kind: 'compare' | 'ask' }> & Pick<WearTarget, 'keepsHands'> & {
  /** Made when it is pasted, or the one from the bench with its note and cost. */
  entry: GearEntry
  /** The item was edited here and then copied again in the game: the visitor says which one counts. */
  versions?: Record<ItemVersion, GearSource>
  /** Entry with the same item before it changed in the game, e.g. with another rune. */
  formerId?: string
  /** Answer of the visitor whether note and cost come along; until then it is the default. */
  takesOver?: boolean
  leftOut?: TradeLinkLeftOut | null
}

/** An item as it was edited here, or as it was just copied in the game. */
export type ItemVersion = 'edited' | 'copied'

/** Note and cost a pasted item can take over. `same` = they are its own, and its former version goes. */
export interface TakeOver { from: GearEntry, name: string, same: boolean, isOn: boolean }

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
  const { placeName, setName, costText, problemText, wishName } = useGearTexts()
  const leftOutTexts = useLeftOutTexts()
  const { load: loadStats } = useTradeStats()
  const { load: loadArt, classOfBase } = useItemArt()
  const {
    worn, wishes, benched, notices, chosen, selection, selected, wished, wishAt, selectionOf, entries, selectedSearch, show, setWeaponSet
  } = useGearView(() => gearSet.value, weaponSet => void change(current => replaceSet(current, { ...gearSet.value, weaponSet })))

  // Selection

  /** Clicked by the visitor and not just opened after pasting: then the next item goes there first. */
  const isPicked = ref(false)
  /** Item whose slot is about to get a wish; an empty slot offers the ways to one anyway. */
  const wishedFor = ref<string | null>(null)
  const awaited = ref(false)
  /** The next item becomes the wish of the open slot, e.g. one a seller has. Only while the ways to a wish are in sight. */
  const awaitsWish = computed({
    get: () => awaited.value && wishPlace.value !== null,
    set: (awaits: boolean) => {
      awaited.value = awaits
    }
  })
  function startWish() {
    wishedFor.value = selected.value?.entry.id ?? null
  }
  function closeWishStart() {
    wishedFor.value = null
    awaitsWish.value = false
  }
  function open(next: GearSelection, picked = false) {
    show(next)
    isPicked.value = picked
    closeWishStart()
  }

  function pick(next: GearSelection) {
    // While a wish asks where it belongs, a slot is the answer.
    if (decision.value?.kind === 'ask' && 'place' in next) return answer(decision.value, next.place)
    dismiss()
    open(next, true)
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
  const takeOver = computed<TakeOver | undefined>(() => {
    const current = inQuestion.value
    if (!current || current.role === 'wish') return undefined
    const former = allEntries(gearSet.value).find(({ id }) => id === current.formerId)
    // What is edited here would be gone with the former version, so that is never the default.
    if (former) return { from: former, name: nameOf(current.gear), same: true, isOn: current.takesOver ?? !isEditedItem(former.source) }
    const from = origin.value ? undefined : compared.value
    return from && (from.entry.note || from.entry.cost) ? { from: from.entry, name: from.name, same: false, isOn: current.takesOver ?? false } : undefined
  })
  const formerVersion = computed(() => takeOver.value?.same && takeOver.value.isOn ? takeOver.value.from : null)
  /** The entry in question with everything it takes over. */
  const decidedEntry = computed(() => decision.value && takeOver.value?.isOn ? withExtrasOf(decision.value.entry, takeOver.value.from) : decision.value?.entry)
  /** The same item is never there twice. */
  const withoutFormer = (set: GearSet, former: GearEntry | null) => former ? removeEntry(set, former.id) : set
  /** The set as it will be, so the comparison shows exactly what the answer does. */
  const decided = computed(() => {
    const current = inQuestion.value
    if (!current) return null
    return current.role === 'wish' ? wishEntry(gearSet.value, current.place, current.entry) : withoutFormer(wearEntry(gearSet.value, decidedEntry.value!, current), formerVersion.value)
  })
  /** Item of the other hand that cannot stay next to a two-handed weapon, unless the visitor says it can. */
  const otherHand = computed(() => {
    const current = inQuestion.value
    if (!current || current.role === 'wish' || current.place === JEWELS) return undefined
    const other = displacedEntries(gearSet.value, current.entry.source, { place: current.place }).find(({ id }) => id !== compared.value?.entry.id)
    return other && worn.value.find(({ entry }) => entry.id === other.id)
  })
  /** Where the item in question is at the moment, missing for a new one. */
  const origin = computed<'bench' | 'wish' | undefined>(() => {
    const has = (entries: GearEntry[]) => entries.some(({ id }) => id === decision.value?.entry.id)
    if (has(gearSet.value.bench)) return 'bench'
    return has(wishedEntries(gearSet.value).map(({ entry }) => entry)) ? 'wish' : undefined
  })
  /** Wish of the slot, which the new item may fulfil. Wishes for jewels belong to no certain one. */
  const decidedWish = computed(() => {
    const { place, role } = inQuestion.value ?? {}
    return place && place !== JEWELS && role === 'worn' ? wishAt(place) : undefined
  })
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
    if (known) {
      // Copied again it can have another price. What was edited here stays until the visitor decides.
      return gear.kind === 'item' && !isItemBefore(known.source, gear.text) ? { ...known, source: { ...known.source, kind: 'item', text: gear.text } } : known
    }
    return gear.kind === 'item' ? createGearEntry(gear.text) : createGearWish(gear.search)
  }

  function versionsOf({ source }: GearEntry, gear: NewGear): OpenDecision['versions'] {
    return gear.kind === 'item' && isItemBefore(source, gear.text) ? { edited: source, copied: { kind: 'item', text: gear.text } } : undefined
  }

  /** The same item as it was before, worn or on the bench. */
  const formerOf = ({ id, source }: GearEntry) => [...wornEntries(gearSet.value).map(({ entry }) => entry), ...gearSet.value.bench]
    .find(entry => entry.id !== id && isFormerVersion(entry.source, source))?.id

  /** Why a changed set has no room for everything; nothing is thrown away for it. */
  function roomProblem(next: GearSet): string | null {
    if (isBenchOverfull(next)) return t('armoury.bench.full', { max: MAX_GEAR_BENCH })
    return isJewelsOverfull(next) ? problemText('jewelsFull') : null
  }

  /** Notes a wish, wherever it comes from. `false` when there is no room for a wished item that has to go. */
  function putWish(place: GearPlace, gear: NewGear, { entry = entryFor(gear, 'wish'), missing }: { entry?: GearEntry, missing?: TradeLinkLeftOut | null } = {}): boolean {
    const replaced = place === JEWELS ? undefined : rivalOf(place, 'wish')
    const next = wishEntry(gearSet.value, place, entry)
    const problem = roomProblem(next)
    if (problem) {
      warn(problem, 'armoury-no-room')
      return false
    }
    if (missing) leftOuts.value = { ...leftOuts.value, [entry.id]: missing }
    const done = change(current => replaceSet(current, next))
    open(selectionOf(place, entry.id))
    const names = { name: nameOf(gear), place: placeName(place), old: replaced?.name ?? '' }
    const notes = [
      replaced?.entry.source.kind === 'item' ? t('armoury.toast.toBench', { names: replaced.name }, 1) : '',
      missing ? t('armoury.toast.leftOut') : ''
    ].filter(Boolean).join(' ')
    announce(t(replaced ? 'armoury.toast.replaced' : 'armoury.toast.wished', names), done, { description: notes || undefined, caution: Boolean(missing) })
    return true
  }

  /** Puts an item on, wherever it comes from; what has to go lies on the bench then. `false` when there is no room for that. */
  function wearNow(entry: GearEntry, name: string, target: WearTarget, { note = '', former = null }: { note?: string, former?: GearEntry | null } = {}): boolean {
    const gone = displacedEntries(gearSet.value, entry.source, target).filter(({ id }) => id !== former?.id).map(nameOfWorn)
    const next = withoutFormer(wearEntry(gearSet.value, entry, target), former)
    const problem = roomProblem(next)
    if (problem) {
      warn(problem, 'armoury-no-room')
      return false
    }
    const done = change(current => replaceSet(current, next))
    open(selectionOf(target.place, entry.id))
    const names = { name, place: placeName(target.place), old: gone.join(', ') }
    const notes = [gone.length ? t('armoury.toast.toBench', { names: names.old }, gone.length) : '', note].filter(Boolean).join(' ')
    announce(t(gone.length ? 'armoury.toast.replaced' : former ? 'armoury.toast.updated' : 'armoury.toast.added', names), done, { description: notes || undefined })
    return true
  }

  /** Puts a pasted item into a free place. The price of its listing becomes the cost like in the comparison, unless one is noted already. */
  function wearPasted(entry: GearEntry, gear: NewGear, place: GearPlace) {
    const price = gear.kind === 'item' && !entry.cost ? cleanCost(gear.item.price) : undefined
    wearNow(withCost(entry, price), nameOf(gear), { place }, { note: price && t('armoury.toast.priceTaken', { price: costText(price) }) })
  }

  function layOnBench(entry: GearEntry, name: string, former: GearEntry | null = null): boolean {
    const next = withoutFormer(benchEntry(gearSet.value, entry), former)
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
  function announceSame({ place, entryId, gear, role, free }: Extract<GearPaste, { kind: 'same' }>) {
    const known = itemOf(entryId)
    const copied = known && gear.kind === 'item' && isItemBefore(known, gear.text) ? gear.text : undefined
    const addAgain = () => {
      const now = planGear(gearSet.value, gear, null, role)
      if (free && now.kind === 'same' && now.free === free) {
        if (role === 'wish') putWish(free, gear)
        else wearPasted(entryFor(gear, role), gear, free)
      } else warn(t('armoury.toast.sameChanged'))
    }
    const takeCopied = () => {
      const now = itemOf(entryId)
      if (copied !== undefined && now && isItemBefore(now, copied)) setSource(entryId, nameOf(gear), { kind: 'item', text: copied })
      else warn(t('armoury.toast.itemChanged'))
    }
    const actions = [
      ...(copied === undefined ? [] : [{ label: t('armoury.edit.takeCopied'), icon: 'i-lucide-rotate-ccw', onClick: takeCopied }]),
      ...(free ? [{ label: t('armoury.addAgain', { place: placeName(free) }), icon: 'i-lucide-plus', onClick: addAgain }] : [])
    ]
    // With an id, pasting several known items leaves one message, so nothing of the one before may stay.
    toast.add({
      id: 'armoury-same-item',
      title: t('armoury.toast.same', { name: nameOf(gear), place: placeName(place) }),
      description: copied === undefined ? undefined : t('armoury.toast.sameEdited'),
      color: 'info',
      icon: 'i-lucide-info',
      duration: actions.length ? UNDO_MS : undefined,
      actions: actions.map(action => ({ ...action, color: 'neutral' as const, variant: 'outline' as const }))
    })
  }

  function follow(plan: GearPaste, missing: TradeLinkLeftOut | null = null): PasteProblem | null {
    if (plan.kind === 'empty') return null
    if (plan.kind === 'problem') return { text: problemText(plan.problem, plan.itemClass) }
    if (plan.kind === 'put') {
      if (plan.role === 'wish') {
        putWish(plan.place, plan.gear, { missing })
        return null
      }
      const entry = entryFor(plan.gear, plan.role)
      const versions = versionsOf(entry, plan.gear)
      const formerId = formerOf(entry)
      const benchedPlan = versions || formerId ? planBenched(gearSet.value, entry, plan.place === JEWELS ? null : plan.place) : undefined
      if (benchedPlan?.kind === 'compare') ask({ ...benchedPlan, gear: plan.gear, entry, versions, formerId })
      else wearPasted(entry, plan.gear, plan.place)
    } else if (plan.kind === 'same') {
      if (plan.gear.kind === 'item' && decision.value?.gear.kind === 'item') dismiss()
      open(selectionOf(plan.place, plan.entryId))
      flash(plan.entryId)
      announceSame(plan)
    } else {
      const entry = entryFor(plan.gear, plan.role)
      ask({ ...plan, entry, versions: versionsOf(entry, plan.gear), formerId: plan.role === 'worn' ? formerOf(entry) : undefined, leftOut: missing })
    }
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
    if (!isTradeLink(text)) return follow(awaitsWish.value && wishPlace.value
      ? planGearPaste(gearSet.value, text, wishPlace.value === JEWELS ? null : wishPlace.value, 'wish')
      : planGearPaste(gearSet.value, text, picked))
    // The slot belongs to this link now, not to what is pasted while it is read.
    isPicked.value = false
    awaitsWish.value = false
    return takeLink(text, typeof picked === 'string' ? picked : null)
  }

  async function takePasted(text: string) {
    if (openSearch.value || openItem.value) {
      if (isTradeLink(text) || parseItemText(text).ok) warn(t(openItem.value ? 'armoury.edit.pasteBlocked' : 'armoury.search.pasteBlocked'), 'armoury-paste-blocked')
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
      if (putWish(place, current.gear, { entry: current.entry, missing: current.leftOut })) dismiss()
    } else decideNext({ ...current, kind: 'compare', place, keepsHands: false })
  }
  const decideNext = (next: OpenDecision) => {
    decisions.value = [next, ...decisions.value.slice(1)]
  }
  /** Jewel that goes for the new one; without one it is added. */
  function decideJewel(jewel?: string) {
    if (inQuestion.value?.place === JEWELS) decideNext({ ...inQuestion.value, jewel })
  }
  function decideTakeOver(takesOver: boolean) {
    if (inQuestion.value) decideNext({ ...inQuestion.value, takesOver })
  }
  function decideHands(keepsHands: boolean) {
    if (inQuestion.value) decideNext({ ...inQuestion.value, keepsHands })
  }
  const version = computed<ItemVersion | undefined>(() => {
    const { versions, entry } = decision.value ?? {}
    return versions && (entry?.source === versions.edited ? 'edited' : 'copied')
  })
  function decideVersion(next: ItemVersion) {
    const current = decision.value
    if (current?.versions) decideNext({ ...current, entry: { ...current.entry, source: current.versions[next] } })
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
      if (putWish(current.place, current.gear, { entry: current.entry, missing: current.leftOut })) dismiss()
    } else if (wearNow(withCost(decidedEntry.value!, cost), nameOf(current.gear), current, { former: formerVersion.value })) dismiss()
  }

  /** The new item is kept, but not worn. */
  function benchDecided(cost?: GearCost) {
    const current = inQuestion.value
    if (!current || current.role === 'wish' || origin.value === 'bench') return
    if (layOnBench(withCost(decidedEntry.value!, cost), nameOf(current.gear), formerVersion.value)) dismiss()
  }

  /** Something from the bench, or a wished jewel, next to what is worn there now. */
  function compareUnworn({ entry }: WornItem) {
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

  /** The item in question becomes the wish of the slot instead; another wish there is asked about first. */
  function wishDecided() {
    const current = inQuestion.value
    if (!current || current.role === 'wish' || origin.value === 'wish') return
    if (current.place !== JEWELS && rivalEntry(gearSet.value, current.place, 'wish')) decideNext({ ...current, role: 'wish' })
    else if (putWish(current.place, current.gear, { entry: current.entry })) dismiss()
  }
  /** The same for something from the bench, without comparing it with what is worn. */
  function wishBenched({ entry }: WornItem) {
    const plan = planBenched(gearSet.value, entry)
    if (plan.kind === 'problem') return warn(problemText(plan.problem, plan.itemClass))
    if (plan.place !== JEWELS && rivalEntry(gearSet.value, plan.place, 'wish')) ask({ ...plan, entry, role: 'wish' })
    else putWish(plan.place, plan.gear, { entry })
  }

  // Search for an entry

  /** What is open, with everything the page knows about it. */
  const shown = computed(() => entries.value.map(entry => ({ ...entry, target: targetOf(entry.worn), leftOut: leftOuts.value[entry.worn.entry.id] })))

  /** Place the ways to a wish are open for: an empty slot, or what an open item was asked to get one for. Jewels have no slot. */
  const wishPlace = computed<GearPlace | null>(() => {
    if (!selection.value || 'bench' in selection.value || wished.value) return null
    if (selected.value && selected.value.entry.id !== wishedFor.value) return null
    if ('place' in selection.value) return selection.value.place
    return selected.value?.isWish ? null : JEWELS
  })
  /** What a new wish can start with. */
  const wishStarts = computed<Partial<Record<WishStart, ItemEditorState>>>(() => wishPlace.value
    ? { ...(selected.value && selectedSearch.value ? { item: selectedSearch.value } : {}), blank: blankWish(wishPlace.value, selected.value?.itemClass) }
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
    putWish(place, newGearWish(withClassOfBase(state, classOfBase)))
  }

  function saveWish({ entry, name }: WornItem, state: ItemEditorState) {
    if (![...worn.value, ...wishes.value].some(other => other.entry.id === entry.id)) return warn(t('armoury.toast.sameChanged'))
    const source = { kind: 'wish' as const, search: gearWishSearch(withClassOfBase(state, classOfBase)) }
    const done = change(current => replaceSet(current, editEntry(gearSet.value, entry.id, { source })))
    announce(t(entry.source.kind === 'item' ? 'armoury.toast.wishedItemChanged' : 'armoury.toast.wishSaved', { name }), done)
  }

  /** Closing the panel by mistake must not cost the changes. */
  const dropWish = (item: WornItem, state: ItemEditorState) => offerToSave(t('armoury.search.dropped', { name: item.name }), t('armoury.search.save'), () => saveWish(item, state))
  function dropNewWish(place: GearPlace, state: ItemEditorState) {
    const { id } = gearSet.value
    offerToSave(t('armoury.search.dropped', { name: placeName(place) }), t('armoury.search.save'), () => gearSet.value.id === id ? createWish(place, state) : warn(t('armoury.toast.sameChanged')))
  }
  function offerToSave(title: string, label: string, save: () => void) {
    toast.add({
      title,
      color: 'warning',
      icon: 'i-lucide-triangle-alert',
      duration: UNDO_MS,
      actions: [{ label, icon: 'i-lucide-save', color: 'neutral', variant: 'outline', onClick: save }]
    })
  }

  // Changing an item itself

  const edited = ref<string | null>(null)
  /** Entry whose item is edited in the side panel; it ends with the entry. */
  const openItem = computed({
    get: () => !decision.value && shown.value.some(({ worn: { entry } }) => entry.id === edited.value && entry.source.kind === 'item') ? edited.value : null,
    set: (id: string | null) => {
      edited.value = id
    }
  })

  function itemOf(id: string): ItemSource | undefined {
    const source = allEntries(gearSet.value).find(entry => entry.id === id)?.source
    return source?.kind === 'item' ? source : undefined
  }
  function setSource(id: string, name: string, source: ItemSource) {
    const done = change(current => replaceSet(current, editEntry(gearSet.value, id, { source })))
    announce(t(source.original === undefined ? 'armoury.toast.itemReset' : 'armoury.toast.itemEdited', { name }), done)
  }

  /** `before` = the text that was changed; when it is another one by now, nothing is overwritten. */
  function saveItem({ entry: { id }, name }: WornItem, text: string, before: string) {
    const source = itemOf(id)
    if (source?.text !== before) return warn(t('armoury.toast.itemChanged'))
    setSource(id, name, withItemText(source, text))
  }
  const dropItem = (item: WornItem, text: string, before: string) =>
    offerToSave(t('armoury.edit.dropped', { name: item.name }), t('armoury.edit.save'), () => saveItem(item, text, before))

  function resetItem({ entry: { id }, name }: WornItem) {
    const source = itemOf(id)
    if (source?.original !== undefined) setSource(id, name, withOriginalText(source))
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
  function matchCharacter(worn: ReadGear[], readings: GameReadings) {
    announce(t('armoury.toast.matched'), setCharacter(matchGame(worn, gearSet.value.character, readings).character))
  }
  function clearRest() {
    announce(t('armoury.toast.restCleared'), setCharacter(cleanCharacter({ ...gearSet.value.character, rest: undefined, maximum: undefined, level: undefined, attributes: undefined })))
  }

  // Sets

  function openSet(id: string) {
    decisions.value = []
    chosen.value = null
    isPicked.value = false
    closeWishStart()
    if (store.value.activeSet !== id) change(current => ({ ...current, activeSet: id }))
  }

  function changeSets(title: (store: ArmouryStore) => string, edit: (store: ArmouryStore) => ArmouryStore, options?: { description?: string, caution?: boolean }) {
    decisions.value = []
    chosen.value = null
    isPicked.value = false
    closeWishStart()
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

  /** Takes over the set of a link, next to the own ones. `false` when there is no room for it. */
  function adoptSet(given: GearSet): boolean {
    if (isFull.value) {
      warn(t('armoury.sets.full', { max: MAX_GEAR_SETS }))
      return false
    }
    changeSets(next => t('armoury.toast.setAdopted', { name: setName(next) }), current => addSets(current, [copyGearSet(given, freeSetName(given.name, takenNames()))]))
    return true
  }

  // Files

  function exportSets(sets: GivenGearSet[], name: string) {
    downloadTextFile(`${name}.json`, buildArmouryExport(sets))
  }
  // Sets that were never named would be counted again in the other browser.
  const named = (set: GearSet): GearSet => ({ ...set, name: setName(store.value, set) })
  const fileName = () => `armoury-${slug(setName(store.value)) || 'set'}`
  const exportSet = () => exportSets([named(gearSet.value)], fileName())
  /** A file for somebody else, with the same content as the link. */
  const exportShared = (options: ShareOptions) => exportSets([sharedGearSet(named(gearSet.value), options)], `${fileName()}-shared`)
  const exportAll = () => exportSets(store.value.sets.map(named), 'armoury')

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
    decisions, decision, compared, decided, otherHand, origin, takeOver, decidedEntry, decideTakeOver, decidedWish, takenSlots, take, takePasted, readingLinks,
    decidePlace, decideJewel, decideHands, version, decideVersion, wearDecided, benchDecided, wishDecided, dismiss,
    compareUnworn, wishBenched, wear, takeOff, remove, edit, setCharacter, matchCharacter, clearRest,
    openSearch, awaitsWish, startWish, closeWishStart, wishPlace, wishStarts, wishProblem, createWish, saveWish, dropWish, dropNewWish, closeLeftOut,
    openItem, saveItem, dropItem, resetItem,
    isFull, openSet, createSet, copySet, renameSet, removeSet, adoptSet, exportSet, exportShared, exportAll, importFile
  }
}
