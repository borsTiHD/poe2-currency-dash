import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, readonly, ref, type Ref } from 'vue'
import { createGearEntry, editEntry, putEntry, replaceSet, type ArmouryStore } from '~/utils/gearStore'
import type { GearSlotId } from '~/utils/gearSlots'

const stored = new Map<string, string>()
const states = new Map<string, Ref<unknown>>()
const listeners: Array<(event: { key: string, newValue: string | null }) => void> = []
const setItem = vi.fn((key: string, value: string) => {
  stored.set(key, value)
})

beforeEach(() => {
  stored.clear()
  states.clear()
  listeners.length = 0
  setItem.mockClear()
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('readonly', readonly)
  vi.stubGlobal('onMounted', (hook: () => void) => hook())
  vi.stubGlobal('useState', (key: string, init: () => unknown) => {
    if (!states.has(key)) states.set(key, ref(init()))
    return states.get(key)
  })
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem })
  vi.stubGlobal('window', { addEventListener: (_: string, listener: typeof listeners[number]) => listeners.push(listener) })
})

afterEach(() => vi.unstubAllGlobals())

const { useWatchlist } = await import('~/composables/useWatchlist')
const { usePortfolio } = await import('~/composables/usePortfolio')
const { useBrowserAlerts } = await import('~/composables/useBrowserAlerts')
const { useArmoury } = await import('~/composables/useArmoury')
const { useStashTabs } = await import('~/composables/useStashTabs')
const { usePersistedState } = await import('~/composables/usePersistedState')
beforeEach(() => vi.stubGlobal('usePersistedState', usePersistedState))

const WATCHLIST = 'poe2-dashboard:watchlist:v1'
const PORTFOLIO = 'poe2-dashboard:portfolio:v1'
const ALERTS = 'poe2-dashboard:browser-alerts:v1'
const STASH = 'poe2-dashboard:stash-tabs:v1'
const ARMOURY = 'poe2-dashboard:armoury:v1'

describe('stored lists', () => {
  it('reads and writes the watchlist in its known place and form', () => {
    stored.set(WATCHLIST, '{"entries":[{"type":"Currency","id":"divine","name":"Divine Orb"}]}')
    const { entries, loaded, toggle } = useWatchlist()
    expect(loaded.value).toBe(true)
    expect(entries.value).toEqual([{ type: 'Currency', id: 'divine', name: 'Divine Orb' }])
    toggle({ type: 'Runes', id: 'iron' })
    expect(JSON.parse(stored.get(WATCHLIST)!).entries.map((entry: { id: string }) => entry.id)).toEqual(['divine', 'iron'])
  })

  it('reads and writes the portfolio per league', () => {
    stored.set(PORTFOLIO, '{"leagues":{"Rise":[{"type":"Currency","id":"divine","amount":2}],"Standard":[{"type":"Currency","id":"chaos","amount":5}]}}')
    const { positions, upsert } = usePortfolio(ref('Rise'))
    expect(positions.value).toMatchObject([{ id: 'divine', amount: 2 }])
    upsert({ type: 'Currency', id: 'exalted', amount: 3 })
    const { leagues } = JSON.parse(stored.get(PORTFOLIO)!)
    expect(leagues.Rise).toHaveLength(2)
    expect(leagues.Standard).toMatchObject([{ id: 'chaos', amount: 5 }])
  })

  it('reads and writes the browser alerts', () => {
    const { add } = useBrowserAlerts()
    add({ league: 'Rise', type: 'Currency', itemId: 'divine', targetId: 'exalted', condition: 'above', value: 300 }, 200)
    expect(JSON.parse(stored.get(ALERTS)!).rules).toMatchObject([{ itemId: 'divine', value: 300, active: false }])
    states.clear()
    expect(useBrowserAlerts().rules.value).toMatchObject([{ itemId: 'divine', value: 300 }])
  })

  it('reads and writes the stash tabs per league and keeps what other tabs of the browser stored', () => {
    const currency = { at: 5, items: [{ type: 'Currency' as const, id: 'divine', amount: 3 }] }
    const { leagues, read, saveTab, forgetLeague } = useStashTabs()
    expect(saveTab('Rise', 'currency', currency)).toBeNull()
    expect(saveTab('Rise', 'currency', { at: 6, items: [] })).toEqual(currency)
    stored.set(STASH, JSON.stringify({ leagues: { Rise: { currency }, Standard: { currency } }, icons: [] }))
    saveTab('Rise', 'essence', { at: 7, items: [] })
    expect(read().leagues).toEqual({ Rise: { currency, essence: { at: 7, items: [] } }, Standard: { currency } })
    saveTab('Rise', 'essence', null)
    forgetLeague('Standard')
    expect(leagues.value).toEqual({ Rise: { currency } })
    expect(read().leagues).toEqual(leagues.value)
  })

  it('stores the armoury and undoes changes in any order', () => {
    const { store, gearSet, unsaved, change } = useArmoury()
    const put = (slot: GearSlotId, text: string) => change(current => replaceSet(current, putEntry(gearSet.value, slot, createGearEntry(text))))
    const worn = () => Object.keys(gearSet.value.slots).sort()
    const helmet = put('helmet', 'a')
    const belt = put('belt', 'b')
    const note = change(current => replaceSet(current, editEntry(gearSet.value, gearSet.value.slots.belt!.id, { note: 'x' })))
    expect(worn()).toEqual(['belt', 'helmet'])
    expect((JSON.parse(stored.get(ARMOURY)!) as ArmouryStore).sets[0]!.slots.belt).toMatchObject({ source: { text: 'b' }, note: 'x' })
    expect(helmet.undo()).toBe(true)
    expect(worn()).toEqual(['belt'])
    expect(note.undo()).toBe(true)
    expect(gearSet.value.slots.belt!.note).toBeUndefined()
    const replaced = put('belt', 'c')
    expect(belt.undo()).toBe(false)
    expect(replaced.undo()).toBe(true)
    expect(gearSet.value.slots.belt).toMatchObject({ source: { text: 'b' } })
    expect(helmet.undo()).toBe(false)

    setItem.mockImplementationOnce(() => {
      throw new Error('quota')
    })
    put('ring1', 'd')
    expect([unsaved.value, worn()]).toEqual([true, ['belt', 'ring1']])
    put('ring2', 'e')
    expect(unsaved.value).toBe(false)
    expect(JSON.parse(stored.get(ARMOURY)!)).toEqual(store.value)
  })

  it('shares one state, reads the storage once and follows other tabs', () => {
    const first = useWatchlist()
    const second = useWatchlist()
    expect(listeners).toHaveLength(1)
    listeners[0]!({ key: PORTFOLIO, newValue: '{}' })
    expect(first.entries.value).toEqual([])
    listeners[0]!({ key: WATCHLIST, newValue: '{"entries":[{"type":"Currency","id":"divine"}]}' })
    expect(second.entries.value).toHaveLength(1)
    expect(setItem).not.toHaveBeenCalled()
  })

  it('works without a usable storage', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') }
    })
    const { entries, toggle } = useWatchlist()
    expect(entries.value).toEqual([])
    toggle({ type: 'Currency', id: 'divine' })
    expect(entries.value).toHaveLength(1)
  })

  it('tells whether the browser stored the value', () => {
    const text = { parse: (raw: string | null) => raw ?? '', serialize: (value: string) => value }
    const { state, set } = usePersistedState('test', text)
    expect(set('kept')).toBe(true)
    expect(stored.get('test')).toBe('kept')
    setItem.mockImplementationOnce(() => {
      throw new Error('quota')
    })
    expect(set('too long')).toBe(false)
    expect([state.value, stored.get('test')]).toEqual(['too long', 'kept'])
  })
})
