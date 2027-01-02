import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, reactive, readonly, ref, shallowRef, watch, type Ref } from 'vue'
import artFile from '~~/shared/data/itemArt.json'
import { DEFAULT_SHARE_OPTIONS, sharedGearSet, sharedSetHash } from '~/utils/gearShare'
import { allEntries, MAX_GEAR_SETS, withCharacter, type GearSet, type GearSource } from '~/utils/gearStore'
import { itemClassOfArt } from '~/utils/itemClasses'
import { FULL_GEAR, STAT_LIST } from './gearSets'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const list = { ...STAT_LIST, updatedAt: '' }
/** Loading the stat list, finished by the test when it is not ready from the start. */
const load = vi.fn<() => Promise<typeof list | null>>()
vi.mock('~/composables/useTradeStats', () => ({ useTradeStats: () => ({ data: { value: list }, failed: { value: false }, load }) }))

interface Message { title: string, description?: string, actions?: Array<{ label: string, onClick: () => void }> }
const messages: Message[] = []
const states = new Map<string, Ref<unknown>>()

vi.stubGlobal('computed', computed)
const { usePersistedState } = await import('~/composables/usePersistedState')
const { useArmouryPage } = await import('~/composables/useArmouryPage')
const { useArmourySums } = await import('~/composables/useArmourySums')
const { useGearView } = await import('~/composables/useGearView')
const { useSharedSet } = await import('~/composables/useSharedSet')
/** Everything that was written to the storage of the browser. */
const stored: string[] = []
const route = reactive<{ path: string, hash: string, query: Record<string, string> }>({ path: '/armoury', hash: '', query: {} })

beforeEach(() => {
  messages.length = 0
  stored.length = 0
  route.hash = ''
  states.clear()
  load.mockReset().mockResolvedValue(list)
  const globals = {
    computed, readonly, ref, shallowRef, watch, usePersistedState,
    onMounted: (hook: () => void) => hook(),
    onBeforeUnmount: () => {},
    useState: (key: string, init: () => unknown) => {
      if (!states.has(key)) states.set(key, ref(init()))
      return states.get(key)
    },
    useI18n: () => ({ t: (key: string, values?: Record<string, unknown>) => values && typeof values === 'object' ? `${key} ${Object.values(values).join(',')}` : key, locale: ref('en') }),
    useRoute: () => route,
    useRouter: () => ({ push: ({ hash = '' }: { hash?: string }) => Object.assign(route, { hash }), resolve: ({ path, hash }: { path: string, hash: string }) => ({ href: `/base${path}${hash}` }) }),
    useToast: () => ({ add: (message: Message) => ({ id: messages.push(message) }), remove: () => {} }),
    useItemArt: () => ({ load: async () => {}, artOf: () => undefined, classOfBase: (baseType: string) => itemClassOfArt((artFile.bases as Record<string, string>)[baseType] ?? '') }),
    localStorage: { getItem: () => null, setItem: (_: string, value: string) => stored.push(value) },
    window: { addEventListener: () => {}, location: { origin: 'https://example.com' } }
  }
  for (const [name, value] of Object.entries(globals)) vi.stubGlobal(name, value)
})
afterEach(() => vi.unstubAllGlobals())

const searchLink = (query: Record<string, unknown>) => `https://www.pathofexile.com/trade2/search/poe2/Standard?q=${encodeURIComponent(JSON.stringify({ query }))}`
const LIFE = { stats: [{ type: 'and', filters: [{ id: 'pseudo.pseudo_total_life', value: { min: 80 } }] }] }
const BELT = searchLink({ type: 'Heavy Belt', ...LIFE, filters: { trade_filters: { filters: { price: { max: 5 } } } } })
const ANYTHING = searchLink(LIFE)

function slowList() {
  const waiting: Array<(value: typeof list | null) => void> = []
  load.mockImplementation(() => new Promise(resolve => waiting.push(resolve)))
  return (value: typeof list | null = list) => waiting.splice(0).forEach(resolve => resolve(value))
}
const slotsOf = (page: ReturnType<typeof useArmouryPage>) => ({ items: page.worn.value.map(({ place }) => place), wishes: page.wishes.value.map(({ place }) => place) })
const undoLast = () => messages.at(-1)!.actions![0]!.onClick()
const settle = () => new Promise(resolve => setTimeout(resolve, 20))

describe('pasting into the armoury', () => {
  it('loses nothing when links and items come in quick succession while the list still loads', async () => {
    const finish = slowList()
    const page = useArmouryPage()
    const pastes = [BELT, GEAR_ITEMS.qualityRing, searchLink({ filters: { type_filters: { filters: { category: { option: 'armour.boots' } } } } }), EXAMPLE_ITEMS.helmet].map(page.take)
    await settle()
    // Items never wait for the list.
    expect(slotsOf(page)).toEqual({ items: ['helmet', 'ring1'], wishes: [] })
    expect(page.readingLinks.value).toBe(2)
    finish()
    expect(await Promise.all(pastes)).toEqual([null, null, null, null])
    expect(slotsOf(page)).toEqual({ items: ['helmet', 'ring1'], wishes: ['boots', 'belt'] })
    expect(page.readingLinks.value).toBe(0)
  })

  it('keeps the item and the wish of a slot, whatever comes first', async () => {
    for (const texts of [[BELT, GEAR_ITEMS.rareBelt], [GEAR_ITEMS.rareBelt, BELT]]) {
      states.clear()
      const page = useArmouryPage()
      for (const text of texts) expect(await page.take(text)).toBeNull()
      expect(page.decision.value).toBeNull()
      expect(page.shown.value.map(({ worn }) => [worn.place, worn.isWish, worn.name])).toEqual([['belt', false, 'Invasion Bond'], ['belt', true, 'Heavy Belt']])
    }
  })

  it('asks before a wish replaces the wish of the slot, and undo brings it back', async () => {
    const page = useArmouryPage()
    for (const text of [GEAR_ITEMS.rareBelt, BELT, searchLink({ type: 'Ornate Belt', ...LIFE })]) await page.take(text)
    expect(page.decision.value).toMatchObject({ kind: 'compare', place: 'belt', gear: { kind: 'wish' } })
    expect(page.compared.value).toMatchObject({ isWish: true, name: 'Heavy Belt' })
    expect(page.takenSlots.value).toEqual(['belt'])
    page.wearDecided()
    expect(page.wished.value).toMatchObject({ name: 'Ornate Belt' })
    expect(page.selected.value).toMatchObject({ name: 'Invasion Bond' })
    messages.at(-1)!.actions![0]!.onClick()
    expect(page.wished.value).toMatchObject({ name: 'Heavy Belt' })
  })

  it('asks for which ring a wish is, and only takes a slot it fits into', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.qualityRing)
    await page.take(EXAMPLE_ITEMS.ring)
    await page.take(searchLink({ filters: { type_filters: { filters: { category: { option: 'accessory.ring' } } } } }))
    expect(page.decision.value).toMatchObject({ kind: 'ask', options: ['ring1', 'ring2'] })
    page.pick({ place: 'helmet' })
    expect(messages.at(-1)!.title).toMatch(/ask\.wrongPlace/)
    page.pick({ place: 'ring2' })
    expect(slotsOf(page)).toEqual({ items: ['ring1', 'ring2'], wishes: ['ring2'] })
    expect(page.decision.value).toBeNull()
  })

  it('keeps the question about an item when a slower link has one, too', async () => {
    const finish = slowList()
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareBelt)
    await page.take(GEAR_ITEMS.normalBelt)
    page.wearDecided()
    const links = [ANYTHING, searchLink(LIFE).replace('80', '90')].map(page.take)
    await page.take(GEAR_ITEMS.uniqueBelt)
    await settle()
    finish()
    await Promise.all(links)
    expect(page.decisions.value.map(({ kind, gear }) => `${kind} ${gear.kind}`)).toEqual(['compare item', 'ask wish', 'ask wish'])
  })

  it('keeps every wish that still needs a decision', async () => {
    const page = useArmouryPage()
    await page.take(ANYTHING)
    await page.take(searchLink({ stats: [{ type: 'and', filters: [{ id: 'pseudo.pseudo_total_mana' }] }] }))
    expect(page.decisions.value.map(({ kind }) => kind)).toEqual(['ask', 'ask'])
    // An item is the newest thing to look at, and gives way to the next one.
    await page.take(GEAR_ITEMS.rareBelt)
    await page.take(GEAR_ITEMS.uniqueBelt)
    await page.take(GEAR_ITEMS.normalBelt)
    expect(page.decisions.value.map(({ gear }) => gear.kind)).toEqual(['item', 'wish', 'wish'])
    page.dismiss()
    // A click on a slot answers the question.
    page.pick({ place: 'amulet' })
    expect(slotsOf(page)).toEqual({ items: ['belt'], wishes: ['amulet'] })
    // The place of the other wish is taken, the one of the item is not.
    page.pick({ place: 'amulet' })
    expect(page.decision.value).toMatchObject({ kind: 'compare', place: 'amulet' })
    page.dismiss()
    expect(page.decision.value).toBeNull()
  })

  it('takes the clicked slot for a wish without a class, but only for that one', async () => {
    const finish = slowList()
    const page = useArmouryPage()
    page.pick({ place: 'ring2' })
    const link = page.take(ANYTHING)
    await page.take(GEAR_ITEMS.qualityRing)
    await settle()
    finish()
    await link
    expect(slotsOf(page)).toEqual({ items: ['ring1'], wishes: ['ring2'] })
  })

  it('names what is missing at the wish, and what is wrong with a link', async () => {
    const page = useArmouryPage()
    expect(await page.take(BELT)).toBeNull()
    expect(page.shown.value[0]!.leftOut).toMatchObject({ skipped: [{ part: 'trade' }] })
    expect(messages.at(-1)!.description).toBe('armoury.toast.leftOut')
    page.closeLeftOut(page.wished.value!)
    expect(page.shown.value[0]!.leftOut).toBeUndefined()
    expect(await page.take('https://www.pathofexile.com/trade2/search/poe2/Standard/J6vKbGYiE')).toEqual({ text: 'itemEditor.problems.savedSearch' })
    const price = searchLink({ filters: { trade_filters: { filters: { price: { max: 5 } } } } })
    expect((await page.take(price))!.text).toMatch(/^armoury\.problems\.emptySearch.*parts\.trade: price/)
    load.mockResolvedValueOnce(null)
    await page.takePasted(ANYTHING)
    expect(page.decision.value).toBeNull()
    messages.at(-1)!.actions![0]!.onClick()
    await settle()
    expect(page.decision.value).toMatchObject({ kind: 'ask' })
  })
})

describe('adjusting a search', () => {
  it('blocks pasting and ends with the entry', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareBelt)
    page.openSearch.value = page.selected.value!.entry.id
    await page.takePasted(GEAR_ITEMS.qualityRing)
    await page.takePasted(ANYTHING)
    expect(page.worn.value).toHaveLength(1)
    expect(page.decision.value).toBeNull()
    expect(messages.filter(({ title }) => title === 'armoury.search.pasteBlocked')).toHaveLength(2)
    page.remove(page.selected.value!)
    await nextTick()
    expect(page.openSearch.value).toBeNull()
  })

  it('makes a wish from the worn item or by hand, and leaves the item as it is', async () => {
    const page = useArmouryPage()
    await page.take(EXAMPLE_ITEMS.boots)
    page.startWish()
    expect(page.wishPlace.value).toBe('boots')
    expect(page.wishStarts.value.blank).toMatchObject({ category: 'armour.boots', rows: [] })
    page.openSearch.value = 'item'
    const before = page.selected.value
    const start = page.wishStarts.value.item!
    page.createWish('boots', { ...start, rows: start.rows.map(row => row.label === 'life' ? { ...row, min: 170 } : row) })
    await nextTick()
    expect(page.selected.value).toEqual(before)
    expect(page.wished.value).toMatchObject({ isWish: true, name: 'Boots' })
    expect(JSON.stringify(page.wished.value!.entry)).not.toContain('Armageddon')
    expect(page.openSearch.value).toBeNull()
    expect(page.wishPlace.value).toBeNull()
    messages.at(-1)!.actions![0]!.onClick()
    expect(slotsOf(page)).toEqual({ items: ['boots'], wishes: [] })

    page.pick({ place: 'helmet' })
    expect(Object.keys(page.wishStarts.value)).toEqual(['blank'])
    page.createWish('helmet', page.wishStarts.value.blank!)
    expect(page.wished.value).toMatchObject({ place: 'helmet', name: 'Helmets' })
  })

  it('offers the ways to a wish next to an item only when asked, and only waits for one while they are in sight', async () => {
    const page = useArmouryPage()
    await page.take(EXAMPLE_ITEMS.boots)
    expect(page.wishPlace.value).toBeNull()
    expect(page.wishStarts.value).toEqual({})
    page.startWish()
    page.awaitsWish.value = true
    page.closeWishStart()
    expect([page.wishPlace.value, page.awaitsWish.value]).toEqual([null, false])

    page.startWish()
    page.awaitsWish.value = true
    page.pick({ place: 'helmet' })
    expect([page.wishPlace.value, page.awaitsWish.value]).toEqual(['helmet', false])
    page.pick({ place: 'boots' })
    expect(page.wishPlace.value).toBeNull()
    await page.take(GEAR_ITEMS.rareBelt)
    expect(slotsOf(page)).toEqual({ items: ['boots', 'belt'], wishes: [] })
  })

  it('adds a wish for a jewel as an entry of its own', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareJewel)
    page.startWish()
    expect(page.wishPlace.value).toBe('jewels')
    page.createWish('jewels', page.wishStarts.value.item!)
    expect(slotsOf(page)).toEqual({ items: ['jewels'], wishes: ['jewels'] })
    expect(page.selected.value!.isWish).toBe(true)
    expect(page.wishPlace.value).toBeNull()
  })

  it('takes a copied item as the wish when asked to, and puts it on later', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareBelt)
    page.startWish()
    page.awaitsWish.value = true
    await page.take(GEAR_ITEMS.uniqueBelt)
    expect(page.awaitsWish.value).toBe(false)
    expect(page.wished.value).toMatchObject({ isWish: true, name: 'Ryslatha\'s Coil', item: { rarity: 'unique' } })
    expect(page.selected.value).toMatchObject({ isWish: false, name: 'Invasion Bond' })
    // Without asking for it, the next item is meant to be worn; the question can still make it the wish.
    await page.take(GEAR_ITEMS.normalBelt)
    expect(page.decision.value).toMatchObject({ kind: 'compare', role: 'worn' })
    page.wishDecided()
    expect(page.decision.value).toMatchObject({ kind: 'compare', role: 'wish' })
    expect(page.compared.value).toMatchObject({ isWish: true, name: 'Ryslatha\'s Coil' })
    page.wearDecided()
    expect(page.wished.value).toMatchObject({ name: 'Heavy Belt' })
    page.wear(page.wished.value!)
    expect(page.shown.value.map(({ worn }) => [worn.name, worn.isWish])).toEqual([['Heavy Belt', false]])
    messages.at(-1)!.actions![0]!.onClick()
    expect(page.shown.value.map(({ worn }) => [worn.name, worn.isWish])).toEqual([['Invasion Bond', false], ['Heavy Belt', true]])
  })

  it('turns a wished item into a search when changed values are saved', async () => {
    const page = useArmouryPage()
    page.pick({ place: 'belt' })
    page.awaitsWish.value = true
    await page.take(GEAR_ITEMS.rareBelt)
    await vi.waitFor(() => expect(page.shown.value[0]?.search).toBeTruthy())
    const wish = page.wished.value!
    expect(wish).toMatchObject({ isWish: true, name: 'Invasion Bond', entry: { source: { kind: 'item' } } })
    page.saveWish(wish, { ...page.shown.value[0]!.search!, looseness: 80 })
    expect(page.wished.value).toMatchObject({ isWish: true, entry: { id: wish.entry.id, source: { kind: 'wish' } } })
    expect(messages.at(-1)!.title).toMatch(/wishedItemChanged/)
    messages.at(-1)!.actions![0]!.onClick()
    expect(page.wished.value!.entry).toEqual(wish.entry)
  })

  it('offers changes that were closed without saving, but only for the same set', async () => {
    const page = useArmouryPage()
    page.pick({ place: 'boots' })
    const blank = page.wishStarts.value.blank!
    page.dropNewWish('boots', blank)
    const late = messages.at(-1)!.actions![0]!
    page.createSet('Other')
    late.onClick()
    expect(page.wishes.value).toEqual([])
    page.dropNewWish('boots', blank)
    messages.at(-1)!.actions![0]!.onClick()
    expect(slotsOf(page).wishes).toEqual(['boots'])
  })

  it('saves a wish with undo, unless it no longer fits the slot', async () => {
    const page = useArmouryPage()
    await page.take(BELT)
    const belt = page.wished.value!
    const search = page.shown.value[0]!.search!
    expect(page.wishProblem('belt', search)).toBeNull()
    expect(page.wishProblem('belt', { ...search, baseType: '', category: 'armour.boots' })).toMatch(/wrongPlace/)
    expect(page.wishProblem('belt', { ...search, baseType: 'Prismatic Ring' })).toMatch(/wrongPlace/)
    expect(page.wishProblem('belt', { ...search, baseType: '', category: '', rows: [] })).toMatch(/needsCondition/)
    page.saveWish(belt, { ...search, baseType: 'Double Belt' })
    expect(page.wished.value).toMatchObject({ name: 'Double Belt', entry: { id: belt.entry.id } })
    messages.at(-1)!.actions![0]!.onClick()
    expect(page.wished.value).toMatchObject({ name: 'Heavy Belt' })
  })
})

describe('deciding about an item for a taken slot', () => {
  const namesIn = (page: ReturnType<typeof useArmouryPage>) => ({ worn: page.worn.value.map(({ name }) => name), bench: page.benched.value.map(({ name }) => name) })
  const priced = (text: string) => `${text}\n--------\nNote: ~price 10 exalted`

  it('enters the price of a pasted item as its cost in a free slot, but never over a noted one', async () => {
    const page = useArmouryPage()
    await page.take(priced(GEAR_ITEMS.normalBelt))
    expect(page.selected.value!.entry.cost).toEqual({ amount: 10, currency: 'exalted' })
    expect(messages.at(-1)!.description).toMatch(/^armoury\.toast\.priceTaken 10 × Exalted Orb/)

    page.edit(page.selected.value!, { cost: { amount: 2, currency: 'divine' } })
    page.takeOff(page.selected.value!)
    await page.take(priced(GEAR_ITEMS.normalBelt))
    expect(page.selected.value).toMatchObject({ place: 'belt', entry: { cost: { amount: 2, currency: 'divine' } } })
    expect(messages.at(-1)!.description).toBeUndefined()

    page.pick({ place: 'boots' })
    await page.take(EXAMPLE_ITEMS.boots)
    expect(page.selected.value!.entry.cost).toBeUndefined()
  })

  it('shows the set as it will be, and lays the old item on the bench', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareBelt)
    page.edit(page.selected.value!, { note: 'from act 3', cost: { amount: 2, currency: 'divine' } })
    await page.take(priced(GEAR_ITEMS.normalBelt))
    const shown = page.decided.value!
    expect(namesIn(page)).toEqual({ worn: ['Invasion Bond'], bench: [] })
    page.wearDecided()
    expect(page.gearSet.value).toEqual(shown)
    expect(namesIn(page)).toEqual({ worn: ['Heavy Belt'], bench: ['Invasion Bond'] })
    expect(page.benched.value[0]!.entry).toMatchObject({ note: 'from act 3', cost: { amount: 2, currency: 'divine' } })
    // The price is only the cost when the visitor says so.
    expect(page.selected.value!.entry.cost).toBeUndefined()
    expect(messages.at(-1)!.description).toBe('armoury.toast.toBench Invasion Bond')
    undoLast()
    expect(namesIn(page)).toEqual({ worn: ['Invasion Bond'], bench: [] })
  })

  it('keeps an offer on the bench, and changes nothing when it is discarded', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareBelt)
    await page.take(GEAR_ITEMS.normalBelt)
    page.dismiss()
    expect(namesIn(page)).toEqual({ worn: ['Invasion Bond'], bench: [] })
    await page.take(priced(GEAR_ITEMS.normalBelt))
    page.benchDecided({ amount: 10, currency: 'exalted' })
    expect(page.decision.value).toBeNull()
    expect(namesIn(page)).toEqual({ worn: ['Invasion Bond'], bench: ['Heavy Belt'] })
    expect(page.selected.value).toMatchObject({ place: 'bench', entry: { cost: { amount: 10, currency: 'exalted' } } })
    expect(page.wishPlace.value).toBeNull()
  })

  it('compares something from the bench again and does not double it when it is pasted once more', async () => {
    const page = useArmouryPage()
    for (const text of [GEAR_ITEMS.rareBelt, GEAR_ITEMS.normalBelt]) await page.take(text)
    page.benchDecided()
    const [lying] = page.benched.value
    page.compareUnworn(lying!)
    expect(page.origin.value).toBe('bench')
    expect(page.marked.value).toEqual({ place: 'belt' })
    // Not a second one of it.
    page.benchDecided()
    expect(namesIn(page)).toEqual({ worn: ['Invasion Bond'], bench: ['Heavy Belt'] })
    page.dismiss()
    await page.take(priced(GEAR_ITEMS.normalBelt))
    expect(page.decision.value!.entry).toMatchObject({ id: lying!.entry.id, source: { text: expect.stringContaining('~price 10') } })
    page.wearDecided()
    expect(namesIn(page)).toEqual({ worn: ['Heavy Belt'], bench: ['Invasion Bond'] })
    expect(page.selected.value!.entry.id).toBe(lying!.entry.id)
    undoLast()
    expect(namesIn(page)).toEqual({ worn: ['Invasion Bond'], bench: ['Heavy Belt'] })
  })

  it('moves an item between bench and wish, as often as the visitor likes', async () => {
    const page = useArmouryPage()
    for (const text of [GEAR_ITEMS.rareBelt, GEAR_ITEMS.normalBelt]) await page.take(text)
    page.benchDecided({ amount: 10, currency: 'exalted' })
    const { id } = page.benched.value[0]!.entry
    const wishOf = () => page.wishes.value.map(({ name, entry }) => [name, entry.id, entry.cost?.amount])
    // From the comparison with what is worn.
    page.compareUnworn(page.benched.value[0]!)
    page.wishDecided()
    expect(page.decision.value).toBeNull()
    expect([namesIn(page), wishOf()]).toEqual([{ worn: ['Invasion Bond'], bench: [] }, [['Heavy Belt', id, 10]]])
    page.takeOff(page.wished.value!)
    expect([namesIn(page).bench, wishOf()]).toEqual([['Heavy Belt'], []])
    // And without comparing.
    page.wishBenched(page.benched.value[0]!)
    expect([namesIn(page).bench, wishOf()]).toEqual([[], [['Heavy Belt', id, 10]]])
    undoLast()
    expect([namesIn(page).bench, wishOf()]).toEqual([['Heavy Belt'], []])
  })

  it('lays a wished item on the bench that gives way to another one, if there is room', async () => {
    const page = useArmouryPage()
    for (const text of [GEAR_ITEMS.rareBelt, GEAR_ITEMS.normalBelt]) await page.take(text)
    page.wishDecided()
    await page.take(GEAR_ITEMS.uniqueBelt)
    page.benchDecided()
    page.wishBenched(page.benched.value[0]!)
    expect(page.decision.value).toMatchObject({ kind: 'compare', role: 'wish' })
    const shown = page.decided.value!
    page.wearDecided()
    expect(page.gearSet.value).toEqual(shown)
    expect([page.wished.value!.name, namesIn(page)]).toEqual(['Ryslatha\'s Coil', { worn: ['Invasion Bond'], bench: ['Heavy Belt'] }])
    expect(messages.at(-1)!.description).toBe('armoury.toast.toBench Heavy Belt')
    undoLast()
    expect([page.wished.value!.name, namesIn(page).bench]).toEqual(['Heavy Belt', ['Ryslatha\'s Coil']])
    for (let i = 0; i < 59; i++) {
      await page.take(GEAR_ITEMS.normalBelt.replace(/Item Level: \d+/, `Item Level: ${i + 1}`))
      page.benchDecided()
    }
    await page.take(GEAR_ITEMS.normalBelt.replace(/Item Level: \d+/, 'Item Level: 77'))
    page.wishDecided()
    const before = page.gearSet.value
    page.wearDecided()
    expect(messages.at(-1)!.title).toBe('armoury.bench.full 60')
    expect(page.gearSet.value).toEqual(before)
    expect(page.decision.value).not.toBeNull()
  })

  it('takes items off and puts them on again without comparing', async () => {
    const page = useArmouryPage()
    for (const text of [GEAR_ITEMS.rareBelt, GEAR_ITEMS.normalBelt]) await page.take(text)
    page.wearDecided()
    page.takeOff(page.selected.value!)
    expect(namesIn(page)).toEqual({ worn: [], bench: ['Heavy Belt', 'Invasion Bond'] })
    page.pick({ bench: page.benched.value[1]!.entry.id })
    expect(page.shown.value[0]!.target).toEqual({ place: 'belt', replaces: '' })
    page.wear(page.selected.value!)
    page.pick({ bench: page.benched.value[0]!.entry.id })
    expect(page.shown.value[0]!.target).toEqual({ place: 'belt', replaces: 'Invasion Bond' })
    page.remove(page.selected.value!)
    expect(namesIn(page)).toEqual({ worn: ['Invasion Bond'], bench: [] })
    undoLast()
    expect(namesIn(page)).toEqual({ worn: ['Invasion Bond'], bench: ['Heavy Belt'] })
  })

  it('takes both hands for a two-handed weapon, unless the visitor keeps the other one', async () => {
    const page = useArmouryPage()
    page.pick({ place: 'main1' })
    await page.take(TWIN_SWORDS.first)
    await page.take(GEAR_ITEMS.crestShield)
    const [sword, shield] = namesIn(page).worn
    page.pick({ place: 'main1' })
    await page.take(GEAR_ITEMS.talisman)
    expect(page.otherHand.value).toMatchObject({ place: 'off1', name: shield })
    page.decideHands(true)
    expect(page.otherHand.value).toMatchObject({ name: shield })
    expect(Object.keys(page.decided.value!.slots).sort()).toEqual(['main1', 'off1'])
    page.decideHands(false)
    page.wearDecided()
    expect(namesIn(page).bench).toEqual([sword, shield])
    expect(page.worn.value.map(({ place }) => place)).toEqual(['main1'])
    undoLast()
    expect(namesIn(page)).toEqual({ worn: [sword, shield], bench: [] })
  })

  it('compares a pasted jewel with the one that is open, or adds it', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareJewel)
    await page.take(GEAR_ITEMS.affinityJewel)
    const [first, second] = page.worn.value
    page.pick({ jewel: first!.entry.id })
    await page.take(GEAR_ITEMS.corruptedJewel)
    expect(page.compared.value?.entry.id).toBe(first!.entry.id)
    page.decideJewel(second!.entry.id)
    expect(page.compared.value?.entry.id).toBe(second!.entry.id)
    page.decideJewel()
    expect(page.compared.value).toBeUndefined()
    expect(page.decided.value!.jewels).toHaveLength(3)
    page.decideJewel(second!.entry.id)
    page.wearDecided()
    expect(page.worn.value).toHaveLength(2)
    expect(namesIn(page).bench).toEqual([second!.name])
  })

  it('moves a jewel between bench and wishes, where none replaces another', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareJewel)
    await page.take(GEAR_ITEMS.affinityJewel)
    for (const jewel of [...page.worn.value]) {
      page.takeOff(jewel)
      page.wishBenched(page.benched.value[0]!)
    }
    const ids = page.wishes.value.map(({ entry }) => entry.id)
    expect([slotsOf(page), page.benched.value]).toEqual([{ items: [], wishes: ['jewels', 'jewels'] }, []])
    // The last one is open and can go back.
    expect(page.selected.value).toMatchObject({ isWish: true, entry: { id: ids[1] } })
    page.takeOff(page.selected.value!)
    expect([page.wishes.value, page.benched.value].map(list => list.map(({ entry }) => entry.id))).toEqual([[ids[0]], [ids[1]]])
    undoLast()
    expect(page.wishes.value.map(({ entry }) => entry.id)).toEqual(ids)
  })

  it('compares a wished jewel with a chosen worn one and swaps them', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareJewel)
    await page.take(GEAR_ITEMS.affinityJewel)
    const [first, second] = page.worn.value
    page.startWish()
    page.awaitsWish.value = true
    await page.take(GEAR_ITEMS.corruptedJewel)
    const wish = page.wishes.value[0]!
    expect([wish.entry.source.kind, page.worn.value.length]).toEqual(['item', 2])

    page.compareUnworn(wish)
    expect([page.origin.value, page.compared.value, page.decidedWish.value]).toEqual(['wish', undefined, undefined])
    page.dismiss()
    expect(page.selected.value?.entry.id).toBe(wish.entry.id)

    page.compareUnworn(wish)
    page.decideJewel(second!.entry.id)
    expect(page.compared.value?.entry.id).toBe(second!.entry.id)
    page.wearDecided()
    expect(page.worn.value.map(({ entry }) => entry.id)).toEqual([first!.entry.id, wish.entry.id])
    expect([page.wishes.value.length, namesIn(page).bench]).toEqual([0, [second!.name]])
  })

  it('notes a pasted jewel as a wish from its comparison', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareJewel)
    page.pick({ jewel: page.worn.value[0]!.entry.id })
    await page.take(GEAR_ITEMS.affinityJewel)
    page.wishDecided()
    expect([page.decision.value, slotsOf(page)]).toEqual([null, { items: ['jewels'], wishes: ['jewels'] }])
  })

  it('names the wish of the slot for the new item', async () => {
    const page = useArmouryPage()
    for (const text of [BELT, GEAR_ITEMS.rareBelt, GEAR_ITEMS.normalBelt]) await page.take(text)
    expect(page.decidedWish.value).toMatchObject({ isWish: true, place: 'belt' })
    page.wearDecided()
    expect(page.wished.value).toMatchObject({ isWish: true, name: 'Heavy Belt' })
  })

  it('throws nothing away when the bench is full', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareBelt)
    for (let i = 0; i < 60; i++) {
      await page.take(GEAR_ITEMS.normalBelt.replace(/Item Level: \d+/, `Item Level: ${i + 1}`))
      page.benchDecided()
    }
    expect(page.benched.value).toHaveLength(60)
    await page.take(GEAR_ITEMS.uniqueBelt)
    const before = page.gearSet.value
    page.wearDecided()
    page.benchDecided()
    expect(messages.at(-1)!.title).toBe('armoury.bench.full 60')
    expect(page.gearSet.value).toEqual(before)
    // The question stays, so nothing has to be copied again.
    expect(page.decision.value).not.toBeNull()
    page.dismiss()
    // One comes, one goes.
    page.wear(page.benched.value[0]!)
    expect(page.benched.value).toHaveLength(60)
  })
})

describe('searching with a bench', () => {
  const searching = (bench: string[], worn: string[] = []) => {
    const entries = (texts: string[], name: string) => texts.map((text, at) => ({ id: `${name}${at}`, source: { kind: 'item' as const, text }, addedAt: 0 }))
    const set: GearSet = { ...FULL_GEAR, slots: {}, wishes: {}, jewels: entries(worn, 'jewel'), bench: entries(bench, 'bench') }
    return useArmourySums(() => set)
  }

  it('finds items of the bench by type, name and modifier, apart from what counts', () => {
    const gear = searching([EXAMPLE_ITEMS.boots, GEAR_ITEMS.rareBelt], [GEAR_ITEMS.rareJewel])
    const sums = JSON.stringify(gear.sums.value)
    expect([gear.found.value, gear.results.value]).toEqual([null, null])
    for (const query of ['boots', 'armageddon', 'movement speed']) {
      gear.query.value = query
      expect([query, [...gear.found.value!], gear.results.value]).toMatchObject([query, ['bench0'], { count: 0, elsewhere: [], benched: 1, stats: [] }])
    }
    gear.query.value = 'nothing like this'
    expect([gear.found.value!.size, gear.results.value!.benched]).toEqual([0, 0])
    expect(JSON.stringify(gear.sums.value)).toBe(sums)
  })

  it('works when everything lies on the bench', () => {
    const gear = searching([EXAMPLE_ITEMS.boots])
    expect([gear.isEmpty.value, gear.isSearchable.value, load.mock.calls.length]).toEqual([true, true, 1])
    gear.query.value = 'cold res'
    expect([...gear.found.value!]).toEqual(['bench0'])
    expect(searching([]).isSearchable.value).toBe(false)
  })
})

describe('pasting an item again that changed in the game', () => {
  const { boots } = EXAMPLE_ITEMS
  const changed = boots.replace(/Drop Blood Ground.*\n.*\(rune\)/, '+12% to Fire Resistance (rune)')
  const extras = { note: 'from the market', cost: { amount: 5, currency: 'divine' } }
  const contentOf = (entry?: { source: unknown, note?: string, cost?: unknown }) => entry && [(entry.source as { text: string }).text, entry.note, entry.cost]
  async function wearing(text: string) {
    const page = useArmouryPage()
    await page.take(text)
    page.edit(page.worn.value[0]!, extras)
    return page
  }

  it('keeps note and cost and replaces the former version, with undo', async () => {
    const page = await wearing(boots)
    const before = page.gearSet.value
    await page.take(changed)
    expect(page.takeOver.value).toMatchObject({ same: true, isOn: true })
    expect(page.decidedEntry.value).toMatchObject(extras)
    expect(page.decided.value!.bench).toEqual([])
    page.wearDecided()
    expect(contentOf(page.gearSet.value.slots.boots)).toEqual([changed, extras.note, extras.cost])
    expect(page.gearSet.value.bench).toEqual([])
    expect(messages.at(-1)!.title).toMatch(/updated/)
    undoLast()
    expect(page.gearSet.value).toEqual(before)
  })

  it('is a new item when the visitor says so', async () => {
    const page = await wearing(boots)
    await page.take(changed)
    page.decideTakeOver(false)
    page.wearDecided()
    expect(contentOf(page.gearSet.value.slots.boots)).toEqual([changed, undefined, undefined])
    expect(page.gearSet.value.bench.map(contentOf)).toEqual([[boots, extras.note, extras.cost]])
  })

  it('goes where the former version is, not into a free place', async () => {
    const page = await wearing(EXAMPLE_ITEMS.ring)
    await page.take(`${EXAMPLE_ITEMS.ring}\n--------\nMirrored`)
    expect(page.marked.value).toEqual({ place: 'ring1' })
    page.wearDecided()
    expect([slotsOf(page).items, page.gearSet.value.slots.ring1]).toMatchObject([['ring1'], extras])
  })

  it('keeps the place of a jewel among the others', async () => {
    const page = await wearing(GEAR_ITEMS.rareJewel)
    await page.take(GEAR_ITEMS.affinityJewel)
    const other = page.gearSet.value.jewels[1]!
    await page.take(`${GEAR_ITEMS.rareJewel}\n--------\nMirrored`)
    page.wearDecided()
    expect(page.gearSet.value.jewels).toMatchObject([extras, { id: other.id }])
    expect(page.gearSet.value.bench).toEqual([])
  })

  it('finds the former version on the bench, too', async () => {
    const page = await wearing(boots)
    page.takeOff(page.worn.value[0]!)
    await page.take(changed)
    expect(page.takeOver.value).toMatchObject({ same: true, isOn: true })
    page.benchDecided()
    expect([slotsOf(page).items, page.gearSet.value.bench.map(contentOf)]).toEqual([[], [[changed, extras.note, extras.cost]]])
  })

  it('does not drop what was edited here unless asked to', async () => {
    const page = await wearing(boots)
    page.saveItem(page.worn.value[0]!, boots.replace('+150(140-159)', '+155(140-159)'), boots)
    await page.take(changed)
    expect(page.takeOver.value).toMatchObject({ same: true, isOn: false })
  })

  it('offers note and cost of any other item it replaces, and the old one keeps them', async () => {
    const page = await wearing(GEAR_ITEMS.rareBelt)
    await page.take(GEAR_ITEMS.uniqueBelt)
    expect(page.takeOver.value).toMatchObject({ same: false, isOn: false })
    page.decideTakeOver(true)
    page.wearDecided()
    expect(page.gearSet.value.slots.belt).toMatchObject(extras)
    expect(page.gearSet.value.bench).toMatchObject([extras])
    // Something from the bench has its own.
    page.compareUnworn(page.benched.value[0]!)
    expect(page.takeOver.value).toBeUndefined()
  })
})

describe('editing an item', () => {
  const changed = (text: string) => text.replace('+91(80-99)', '+97(80-99)')
  const lifeOf = (source?: GearSource) => source?.kind === 'item' ? source.text.match(/\+\d+(?=\(80-99\))/)?.[0] : undefined
  /** A page with the belt edited from 91 to 97 life. */
  async function edited() {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareBelt)
    page.saveItem(page.selected.value!, changed(GEAR_ITEMS.rareBelt), GEAR_ITEMS.rareBelt)
    return page
  }

  it('saves, marks and resets it, each with undo', async () => {
    const page = await edited()
    expect(page.selected.value).toMatchObject({ isEdited: true, entry: { source: { original: GEAR_ITEMS.rareBelt } } })
    expect(messages.at(-1)!.title).toMatch(/itemEdited Invasion Bond/)
    page.edit(page.selected.value!, { note: 'mine' })
    page.resetItem(page.selected.value!)
    expect(page.selected.value).toMatchObject({ isEdited: false, entry: { note: 'mine', source: { kind: 'item', text: GEAR_ITEMS.rareBelt } } })
    undoLast()
    expect(lifeOf(page.selected.value!.entry.source)).toBe('+97')
    messages[1]!.actions![0]!.onClick()
    expect(page.selected.value).toMatchObject({ isEdited: false, entry: { note: 'mine' } })
  })

  it('blocks pasting while it is open, and ends with the entry', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareBelt)
    page.openItem.value = page.selected.value!.entry.id
    await page.takePasted(GEAR_ITEMS.qualityRing)
    expect(messages.at(-1)!.title).toBe('armoury.edit.pasteBlocked')
    expect(slotsOf(page).items).toEqual(['belt'])
    page.remove(page.selected.value!)
    expect(page.openItem.value).toBeNull()
  })

  it('is not offered for a search', async () => {
    const page = useArmouryPage()
    await page.take(BELT)
    page.openItem.value = page.wished.value!.entry.id
    expect(page.openItem.value).toBeNull()
  })

  it('overwrites nothing that was changed meanwhile, and offers changes that were not saved', async () => {
    const page = await edited()
    const item = page.selected.value!
    page.saveItem(item, GEAR_ITEMS.normalBelt, GEAR_ITEMS.rareBelt)
    expect(messages.at(-1)!.title).toBe('armoury.toast.itemChanged')
    const text = (item.entry.source as { text: string }).text
    page.dropItem(item, text.replace('+97(', '+80('), text)
    expect(lifeOf(page.selected.value!.entry.source)).toBe('+97')
    messages.at(-1)!.actions![0]!.onClick()
    expect(lifeOf(page.selected.value!.entry.source)).toBe('+80')
  })

  it('keeps the change of a worn item when the real one is pasted again, unless the visitor takes that', async () => {
    const page = await edited()
    await page.take(GEAR_ITEMS.rareBelt)
    expect(lifeOf(page.selected.value!.entry.source)).toBe('+97')
    expect(messages.at(-1)).toMatchObject({ description: 'armoury.toast.sameEdited', actions: [{ label: 'armoury.edit.takeCopied' }] })
    const { id } = page.selected.value!.entry
    messages.at(-1)!.actions![0]!.onClick()
    expect(page.selected.value).toMatchObject({ isEdited: false, entry: { id, source: { text: GEAR_ITEMS.rareBelt } } })
    undoLast()
    expect(page.selected.value!.isEdited).toBe(true)
  })

  it('asks which one counts when the edited one lies on the bench, also with a free slot', async () => {
    for (const other of [undefined, GEAR_ITEMS.normalBelt]) {
      states.clear()
      const page = await edited()
      page.takeOff(page.selected.value!)
      if (other) await page.take(other)
      const [lying] = page.benched.value
      await page.take(GEAR_ITEMS.rareBelt)
      expect(page.decision.value).toMatchObject({ kind: 'compare', place: 'belt', entry: { id: lying!.entry.id } })
      expect(page.version.value).toBe('edited')
      expect(lifeOf(page.decision.value!.entry.source)).toBe('+97')
      page.dismiss()
      expect(page.benched.value[0]!.isEdited).toBe(true)
      await page.take(GEAR_ITEMS.rareBelt)
      page.decideVersion('copied')
      expect(page.version.value).toBe('copied')
      page.decideVersion('edited')
      page.decideVersion('copied')
      page.wearDecided()
      expect(page.selected.value).toMatchObject({ isEdited: false, entry: { id: lying!.entry.id, source: { text: GEAR_ITEMS.rareBelt } } })
      undoLast()
      expect(page.benched.value.find(({ entry }) => entry.id === lying!.entry.id)!.isEdited).toBe(true)
    }
  })

  it('wears the edited one from the bench as it is', async () => {
    const page = await edited()
    page.takeOff(page.selected.value!)
    page.wear(page.benched.value[0]!)
    expect(page.selected.value!.isEdited).toBe(true)
    page.resetItem(page.selected.value!)
    expect(page.selected.value!.isEdited).toBe(false)
  })
})

describe('the set of a link', () => {
  const FOREIGN: GearSet = withCharacter({ ...FULL_GEAR, name: 'Endgame', weaponSet: 2 }, { stage: 'act3' })
  async function hashOf(set: GearSet) {
    const link = await sharedSetHash(sharedGearSet(set, DEFAULT_SHARE_OPTIONS))
    return link.ok ? link.hash : ''
  }
  const opened = (shared: ReturnType<typeof useSharedSet>) => vi.waitFor(() => {
    const link = shared.link.value
    if (link?.state !== 'open') throw new Error(link?.state)
    return link
  })

  it('is shown without storing anything, whatever is opened there', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareBelt)
    const [own, writes] = [JSON.stringify(page.store.value), stored.length]
    route.hash = await hashOf(FOREIGN)
    const { set, skipped } = await opened(useSharedSet())
    expect(skipped).toBe(0)

    const weaponSet = ref(set.weaponSet)
    const view = useGearView(() => ({ ...set, weaponSet: weaponSet.value }), (next) => {
      weaponSet.value = next
    })
    expect(view.worn.value).toHaveLength(allEntries(FOREIGN).length)
    expect(view.selected.value?.place).toBe('main2')
    view.setWeaponSet(3)
    expect(view.selection.value).toEqual({ place: 'main3' })
    view.show({ place: 'main1' })
    expect(weaponSet.value).toBe(1)
    expect(view.entries.value.map(({ worn }) => worn.place)).toEqual(['main1'])
    expect([JSON.stringify(page.store.value), stored.length]).toEqual([own, writes])
  })

  it('follows the address: another link, a broken one, none and back', async () => {
    const [first, second] = [await hashOf(FOREIGN), await hashOf({ ...FOREIGN, name: 'Other' })]
    const shared = useSharedSet()
    expect(shared.link.value).toBeNull()
    route.hash = first
    await nextTick()
    expect(shared.link.value).toEqual({ state: 'reading' })
    // The slower first one must not come after the second one.
    route.hash = second
    expect((await opened(shared)).set.name).toBe('Other')
    route.hash = `${second.slice(0, 60)}`
    await vi.waitFor(() => expect(shared.link.value).toEqual({ state: 'problem', problem: 'broken' }))
    shared.close()
    await nextTick()
    expect(shared.link.value).toBeNull()
    route.hash = '#search&f=total.life:50'
    await nextTick()
    expect(shared.link.value).toBeNull()
    route.hash = first
    await nextTick()
    expect((await opened(shared)).set.name).toBe('Endgame')
    expect(shared.addressOf(first)).toBe(`https://example.com/base/armoury${first}`)
    expect(stored).toEqual([])
  })

  it('becomes one more set of the visitor, with undo', async () => {
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareBelt)
    const own = page.gearSet.value
    const given = { ...FOREIGN, name: 'Endgame' }
    for (const name of ['Endgame', 'Endgame (2)']) {
      expect(page.adoptSet(given)).toBe(true)
      expect(page.gearSet.value).toMatchObject({ name, weaponSet: 2, character: { stage: 'act3' } })
    }
    const ids = page.store.value.sets.flatMap(set => [set.id, ...allEntries(set).map(({ id }) => id)])
    expect(new Set([...ids, given.id, ...allEntries(given).map(({ id }) => id)]).size).toBe(ids.length + 1 + allEntries(given).length)
    expect(page.store.value.sets[0]).toEqual(own)
    messages.at(-1)!.actions![0]!.onClick()
    expect(page.store.value.sets.map(({ name }) => name)).toEqual(['', 'Endgame'])
  })

  it('needs room for another set', () => {
    const page = useArmouryPage()
    while (!page.isFull.value) page.createSet('Mine')
    const before = JSON.stringify(page.store.value)
    expect(page.adoptSet(FOREIGN)).toBe(false)
    expect(messages.at(-1)!.title).toBe(`armoury.sets.full ${MAX_GEAR_SETS}`)
    expect(JSON.stringify(page.store.value)).toBe(before)
  })
})
