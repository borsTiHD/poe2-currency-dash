import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, readonly, ref, shallowRef, watch, type Ref } from 'vue'
import artFile from '~~/shared/data/itemArt.json'
import statFile from '~~/shared/data/tradeStats.json'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import { itemClassOfArt } from '~/utils/itemClasses'
import { listTradeStats } from '~/utils/tradeStatMatch'
import { GEAR_ITEMS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const list = { index: buildTradeStatIndex(statFile), stats: listTradeStats(statFile), updatedAt: '' }
/** Loading the stat list, finished by the test when it is not ready from the start. */
const load = vi.fn<() => Promise<typeof list | null>>()
vi.mock('~/composables/useTradeStats', () => ({ useTradeStats: () => ({ data: { value: list }, failed: { value: false }, load }) }))

interface Message { title: string, description?: string, actions?: Array<{ label: string, onClick: () => void }> }
const messages: Message[] = []
const states = new Map<string, Ref<unknown>>()

vi.stubGlobal('computed', computed)
const { usePersistedState } = await import('~/composables/usePersistedState')
const { useArmouryPage } = await import('~/composables/useArmouryPage')

beforeEach(() => {
  messages.length = 0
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
    useToast: () => ({ add: (message: Message) => ({ id: messages.push(message) }), remove: () => {} }),
    useItemArt: () => ({ load: async () => {}, artOf: () => undefined, classOfBase: (baseType: string) => itemClassOfArt((artFile.bases as Record<string, string>)[baseType] ?? '') }),
    localStorage: { getItem: () => null, setItem: () => {} },
    window: { addEventListener: () => {} }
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
const settle = () => new Promise(resolve => setTimeout(resolve, 20))

describe('pasting into the armoury', () => {
  it('loses nothing when links and items come in quick succession while the list still loads', async () => {
    const finish = slowList()
    const page = useArmouryPage()
    const kinds = () => Object.fromEntries(page.worn.value.map(({ place, isWish }) => [place, isWish]))
    const pastes = [BELT, GEAR_ITEMS.qualityRing, searchLink({ filters: { type_filters: { filters: { category: { option: 'armour.boots' } } } } }), EXAMPLE_ITEMS.helmet].map(page.take)
    await settle()
    // Items never wait for the list.
    expect(kinds()).toEqual({ ring1: false, helmet: false })
    expect(page.readingLinks.value).toBe(2)
    finish()
    expect(await Promise.all(pastes)).toEqual([null, null, null, null])
    expect(kinds()).toEqual({ ring1: false, helmet: false, belt: true, boots: true })
    expect(page.readingLinks.value).toBe(0)
  })

  it('asks when an item took the slot before the link was read', async () => {
    const finish = slowList()
    const page = useArmouryPage()
    const link = page.take(BELT)
    await page.take(GEAR_ITEMS.rareBelt)
    await settle()
    finish()
    await link
    expect(page.worn.value.map(({ place, isWish }) => [place, isWish])).toEqual([['belt', false]])
    expect(page.decision.value).toMatchObject({ kind: 'compare', slot: 'belt', gear: { kind: 'wish' } })
    page.wearDecided()
    expect(page.worn.value[0]).toMatchObject({ place: 'belt', isWish: true, name: 'Heavy Belt' })
    expect(page.decision.value).toBeNull()
    messages.at(-1)!.actions![0]!.onClick()
    expect(page.worn.value[0]).toMatchObject({ isWish: false })
  })

  it('keeps the question about an item when a slower link has one, too', async () => {
    const finish = slowList()
    const page = useArmouryPage()
    await page.take(GEAR_ITEMS.rareBelt)
    const links = [ANYTHING, BELT].map(page.take)
    await page.take(GEAR_ITEMS.uniqueBelt)
    await settle()
    finish()
    await Promise.all(links)
    expect(page.decisions.value.map(({ kind, gear }) => `${kind} ${gear.kind}`)).toEqual(['compare item', 'ask wish', 'compare wish'])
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
    expect(page.worn.value.map(({ place }) => place)).toEqual(['belt', 'amulet'])
    page.pick({ place: 'belt' })
    expect(page.decision.value).toMatchObject({ kind: 'compare', slot: 'belt' })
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
    expect(page.worn.value.map(({ place, isWish }) => [place, isWish])).toEqual([['ring1', false], ['ring2', true]])
  })

  it('names what is missing at the wish, and what is wrong with a link', async () => {
    const page = useArmouryPage()
    expect(await page.take(BELT)).toBeNull()
    expect(page.leftOut.value).toMatchObject({ skipped: [{ part: 'trade' }] })
    expect(messages.at(-1)!.description).toBe('armoury.toast.leftOut')
    page.closeLeftOut()
    expect(page.leftOut.value).toBeUndefined()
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
    page.searching.value = true
    await page.takePasted(GEAR_ITEMS.qualityRing)
    await page.takePasted(ANYTHING)
    expect(page.worn.value).toHaveLength(1)
    expect(page.decision.value).toBeNull()
    expect(messages.filter(({ title }) => title === 'armoury.search.pasteBlocked')).toHaveLength(2)
    page.remove(page.selected.value!)
    await nextTick()
    expect(page.searching.value).toBe(false)
  })

  it('saves a wish with undo, unless it no longer fits the slot', async () => {
    const page = useArmouryPage()
    await page.take(BELT)
    const belt = page.selected.value!
    const search = page.search.value!
    expect(page.wishProblem(search)).toBeNull()
    expect(page.wishProblem({ ...search, baseType: '', category: 'armour.boots' })).toMatch(/wrongPlace/)
    expect(page.wishProblem({ ...search, baseType: 'Prismatic Ring' })).toMatch(/wrongPlace/)
    expect(page.wishProblem({ ...search, baseType: '', category: '', rows: [] })).toMatch(/needsCondition/)
    page.saveWish(belt, { ...search, baseType: 'Double Belt' })
    expect(page.selected.value).toMatchObject({ name: 'Double Belt', entry: { id: belt.entry.id } })
    messages.at(-1)!.actions![0]!.onClick()
    expect(page.selected.value).toMatchObject({ name: 'Heavy Belt' })
  })
})
