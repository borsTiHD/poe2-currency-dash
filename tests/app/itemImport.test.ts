import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import statFile from '~~/shared/data/tradeStats.json'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import { useItemImport } from '~/composables/useItemImport'
import { MAX_ITEM_TEXT_LENGTH } from '~/utils/itemText'
import { listTradeStats } from '~/utils/tradeStatMatch'
import { GEAR_ITEMS } from './gearTexts'

const list = { index: buildTradeStatIndex(statFile), stats: listTradeStats(statFile), updatedAt: '' }
/** Loading the stat list, finished by the test when it is not ready from the start. */
const load = vi.fn<() => Promise<typeof list | null>>()
vi.mock('~/composables/useTradeStats', () => ({ useTradeStats: () => ({ failed: { value: false }, load }) }))

beforeEach(() => {
  vi.stubGlobal('ref', ref)
  vi.stubGlobal('computed', computed)
  load.mockResolvedValue(list)
})
afterEach(() => vi.unstubAllGlobals())

const searchLink = (query: Record<string, unknown>) => `https://www.pathofexile.com/trade2/search/poe2/Standard?q=${encodeURIComponent(JSON.stringify({ query }))}`
const BELT_LINK = searchLink({ type: 'Heavy Belt', filters: { trade_filters: { filters: { price: { max: 5 } } } } })

/** Loads the list only when told to. */
function slowList() {
  const waiting: Array<(value: typeof list | null) => void> = []
  load.mockImplementation(() => new Promise(resolve => waiting.push(resolve)))
  return (value: typeof list | null = list) => waiting.splice(0).forEach(resolve => resolve(value))
}

describe('useItemImport', () => {
  it('reads an item together with its text', async () => {
    const { read, text, problem, leftOut, reading } = useItemImport()
    const result = await read(GEAR_ITEMS.qualityRing)
    if (!result.ok || result.found.kind !== 'item') throw new Error('no item')
    expect(result.found.source).toBe(GEAR_ITEMS.qualityRing)
    expect(result.found.item).toMatchObject({ name: 'Oblivion Knot', baseType: 'Prismatic Ring' })
    expect(result.found.mods.matched.map(mod => mod.text)).toContain('+19% to all Elemental Resistances')
    expect([text.value, problem.value, leftOut.value, reading.value]).toEqual([GEAR_ITEMS.qualityRing, null, null, false])
  })

  it('reads the search of a link and names what the editor cannot do', async () => {
    const { read, leftOut } = useItemImport()
    const result = await read(BELT_LINK)
    if (!result.ok || result.found.kind !== 'search') throw new Error('no search')
    expect(result.found).toMatchObject({ source: BELT_LINK, state: { baseType: 'Heavy Belt' } })
    expect(leftOut.value).toMatchObject({ skipped: [{ part: 'trade' }], unselectedGroups: false })
    // It belongs to this link only.
    await read(GEAR_ITEMS.rareBelt)
    expect(leftOut.value).toBeNull()
  })

  it('tells what is wrong with a text and forgets it with the next one', async () => {
    const { read, problem, text } = useItemImport()
    expect(await read('hello')).toEqual({ ok: false, problem: 'unknown' })
    expect([problem.value, text.value]).toEqual(['unknown', ''])
    expect(await read('https://www.pathofexile.com/trade2/search/poe2/Standard/J6vKbGYiE')).toEqual({ ok: false, problem: 'savedSearch' })
    expect(problem.value).toBe('savedSearch')
    expect(await read('')).toEqual({ ok: false, problem: undefined })
    expect(problem.value).toBeNull()
    await read('hello')
    expect((await read(GEAR_ITEMS.rareBelt)).ok).toBe(true)
    expect(problem.value).toBeNull()
  })

  it('drops an item when another one comes while it is loading', async () => {
    const finish = slowList()
    const { read, text, reading } = useItemImport()
    const first = read(GEAR_ITEMS.rareBelt)
    const second = read(GEAR_ITEMS.qualityRing)
    expect(reading.value).toBe(true)
    finish()
    expect(await first).toEqual({ ok: false })
    expect(await second).toMatchObject({ ok: true, found: { source: GEAR_ITEMS.qualityRing } })
    expect([text.value, reading.value]).toEqual([GEAR_ITEMS.qualityRing, false])
  })

  it('reads the same text pasted twice only once', async () => {
    const finish = slowList()
    const { read } = useItemImport()
    const both = [read(GEAR_ITEMS.rareBelt), read(GEAR_ITEMS.rareBelt)]
    finish()
    expect((await Promise.all(both)).map(result => result.ok)).toEqual([false, true])
  })

  it('keeps loading an item when something else is pasted that cannot be read', async () => {
    const finish = slowList()
    const { read, problem } = useItemImport()
    const item = read(GEAR_ITEMS.rareBelt)
    expect(await read('hello')).toEqual({ ok: false, problem: 'unknown' })
    expect(problem.value).toBe('unknown')
    finish()
    expect((await item).ok).toBe(true)
  })

  it('drops what is loading when the text field changes or everything is reset', async () => {
    const finish = slowList()
    const { read, text, reading, reset } = useItemImport()
    const typed = read(GEAR_ITEMS.rareBelt)
    text.value = ''
    expect(reading.value).toBe(false)
    finish()
    expect(await typed).toEqual({ ok: false })
    const pasted = read(GEAR_ITEMS.rareBelt)
    reset()
    finish()
    expect(await pasted).toEqual({ ok: false })
    expect([text.value, reading.value]).toEqual(['', false])
  })

  it('keeps the text to try again when the stat list does not load', async () => {
    load.mockResolvedValueOnce(null)
    const { read, text, reading, problem } = useItemImport()
    expect(await read(GEAR_ITEMS.rareBelt)).toEqual({ ok: false })
    expect([text.value, reading.value, problem.value]).toEqual([GEAR_ITEMS.rareBelt, false, null])
    expect((await read(text.value)).ok).toBe(true)
  })

  it('reads no more than the longest item text', async () => {
    const { read, text } = useItemImport()
    await read(GEAR_ITEMS.rareBelt.padEnd(MAX_ITEM_TEXT_LENGTH * 2, '\n'))
    expect(text.value).toHaveLength(MAX_ITEM_TEXT_LENGTH)
  })
})
