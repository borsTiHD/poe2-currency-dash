import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import tierFile from '~~/shared/data/modTiers.json'
import type { ItemSource } from '~/utils/gearStore'
import { STAT_LIST } from './gearSets'
import { EXAMPLE_ITEMS } from './itemTexts'

const load = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('~/composables/useTradeStats', () => ({ useTradeStats: () => ({ data: { value: STAT_LIST }, failed: { value: false }, load }) }))
vi.mock('~/composables/useModTiers', () => ({ useModTiers: () => ({ data: { value: tierFile }, load }) }))
vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
const { useItemTextEdit } = await import('~/composables/useItemTextEdit')
afterAll(() => vi.unstubAllGlobals())

const TEXT = EXAMPLE_ITEMS.ring
const source = ref<ItemSource>({ kind: 'item', text: TEXT })
beforeEach(() => {
  source.value = { kind: 'item', text: TEXT }
})

describe('useItemTextEdit', () => {
  it('follows the changes and gives the old text back without them', () => {
    const { item, text, changed, remove, restore, discard } = useItemTextEdit(() => source.value)
    expect([text.value, changed.value]).toEqual([TEXT, false])
    const { key } = item.value!.mods.at(-1)!
    remove(key)
    expect(changed.value).toBe(true)
    expect(text.value.length).toBeLessThan(TEXT.length)
    restore(key)
    expect([text.value, changed.value]).toEqual([TEXT, false])
    remove(key)
    discard()
    expect(changed.value).toBe(false)
  })

  it('drops a typed value when the field is emptied', () => {
    const { item, edit, text, setValue } = useItemTextEdit(() => source.value)
    const number = item.value!.mods.flatMap(mod => mod.parts.flatMap(part => part.numbers))[0]!
    setValue(number.key, 1)
    expect(text.value).not.toBe(TEXT)
    setValue(number.key, undefined)
    expect(edit.value.values).toEqual({})
    expect(text.value).toBe(TEXT)
  })

  it('cannot be saved while a new mod has no values', () => {
    const { edit, problem, add, replaceAdded, removeAdded } = useItemTextEdit(() => source.value)
    add(STAT_LIST.stats.find(stat => stat.text === '# to maximum Mana')!)
    expect(problem.value).toBe('incomplete')
    const added = edit.value.added[0]!
    replaceAdded({ ...added, values: added.values.map(() => 20) })
    expect(problem.value).toBeNull()
    removeAdded(added.key)
    expect(edit.value.added).toEqual([])
  })

  it('keeps the text it was opened with until it starts again', () => {
    const { text, start } = useItemTextEdit(() => source.value)
    source.value = { kind: 'item', text: EXAMPLE_ITEMS.helmet }
    expect(text.value).toBe(TEXT)
    start()
    expect(text.value).toBe(EXAMPLE_ITEMS.helmet)
    expect(load).toHaveBeenCalledTimes(2)
  })
})
