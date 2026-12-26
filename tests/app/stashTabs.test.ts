import { describe, expect, it } from 'vitest'
import { amountsInOtherTabs, findIcon, learnIcons, parseStashStore, type StashIcon } from '~/utils/stashTabs'

const print = (value: number) => btoa(String.fromCharCode(...Array<number>(12).fill(value)))
const icon = (value: number, id: string): StashIcon => ({ print: print(value), item: { type: 'Forgemarks', id } })

describe('parseStashStore', () => {
  it('reads tabs and icons and drops invalid entries', () => {
    const divine = { type: 'Currency', id: 'divine', amount: 3 }
    const store = parseStashStore(JSON.stringify({
      leagues: {
        A: { currency: { at: 5, items: [divine, { type: 'Nope', id: 'x', amount: 1 }] }, unknownTab: { at: 5, items: [] }, essence: { at: 'x', items: [] } },
        B: 'broken'
      },
      icons: [icon(10, 'mark'), { print: '<>', item: { type: 'Currency', id: 'x' } }, { print: print(1), item: { type: 'Nope', id: 'x' } }]
    }))
    expect(store).toEqual({ leagues: { A: { currency: { at: 5, items: [divine] } } }, icons: [icon(10, 'mark')] })
    expect(parseStashStore('{')).toEqual({ leagues: {}, icons: [] })
    expect(parseStashStore(null)).toEqual({ leagues: {}, icons: [] })
  })
})

describe('icons', () => {
  it('finds a nearly identical icon and replaces its item', () => {
    const icons = learnIcons([icon(10, 'old'), icon(90, 'other')], [icon(11, 'new')])
    expect(icons.map(entry => entry.item.id)).toEqual(['new', 'other'])
    expect(findIcon(icons, print(10))?.id).toBe('new')
    expect(findIcon(icons, print(50))).toBeNull()
    expect(findIcon(icons, undefined)).toBeNull()
  })
})

describe('amountsInOtherTabs', () => {
  it('adds up the other tabs', () => {
    const splinter = (amount: number) => ({ at: 1, items: [{ type: 'Breach' as const, id: 'splinter', amount }] })
    expect(amountsInOtherTabs({ breach: splinter(5), fragments: splinter(90), currency: splinter(1) }, 'breach')).toEqual(new Map([['Breach:splinter', 91]]))
  })
})
