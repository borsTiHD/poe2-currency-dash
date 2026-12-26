import { describe, expect, it } from 'vitest'
import { MAX_PORTFOLIO_POSITIONS, type PortfolioPosition } from '~/utils/portfolio'
import { applyStashChanges, buildStashRows, knownTabItems } from '~/utils/stashImport'
import { CURRENCY_LAYOUT } from '~/utils/stashLayouts'
import type { StashStack } from '~/utils/stashScan'
import type { StashItem } from '~/utils/stashTabs'

const item = (id: string, name?: string, type: StashItem['type'] = 'Currency'): StashItem => ({ type, id, ...(name ? { name } : {}) })
const position = (id: string, amount: number, type: StashItem['type'] = 'Currency'): PortfolioPosition => ({ type, id, amount })
const items = [item('divine', 'Divine Orb'), item('chaos', 'Chaos Orb'), item('gcp', 'Gemcutter\'s Prism'), item('vaal', 'Vaal Orb')]
const findItem = (name: string) => items.find(entry => entry.name === name) ?? null
const mark = item('mark', 'Forgemark', 'Forgemarks')
const findPrint = (print: string | undefined) => print === 'mark' ? mark : null
const nowhere = new Map<string, number>()

function stack(name: string | null, count: number | null, print?: string, index = 0): StashStack {
  const slot = CURRENCY_LAYOUT.slots.filter(entry => entry.name === name)[index]!
  return { slot, count, uncertain: false, box: { x: 0, y: 0, size: 70 }, ...(print ? { print } : {}) }
}

describe('knownTabItems', () => {
  const positions = [position('divine', 12), position('chaos', 5), position('rune', 2, 'Runes')]

  it('uses the last screenshot of the tab', () => {
    expect(knownTabItems(CURRENCY_LAYOUT, [position('vaal', 1)], positions, nowhere, findItem)).toEqual([position('vaal', 1)])
  })

  it('starts with the portfolio without what lies in other tabs', () => {
    expect(knownTabItems(CURRENCY_LAYOUT, null, positions, new Map([['Currency:divine', 2], ['Currency:chaos', 5]]), findItem))
      .toEqual([position('divine', 10)])
  })
})

describe('buildStashRows', () => {
  it('shows what was added to and removed from the tab', () => {
    const rows = buildStashRows(
      CURRENCY_LAYOUT,
      [stack('Divine Orb', 15), stack('Chaos Orb', 20), stack('Gemcutter\'s Prism', 3), stack('Orb of Alchemy', 54), stack(null, 8), stack(null, 4, 'mark', 1)],
      [position('divine', 18), position('chaos', 20), position('vaal', 7)],
      findItem,
      findPrint
    )
    expect(rows.map(row => [row.name, row.kind, row.previous, row.count, row.item?.id ?? null])).toEqual([
      ['Chaos Orb', 'same', 20, 20, 'chaos'],
      ['Orb of Alchemy', 'more', 0, 54, null],
      ['Divine Orb', 'less', 18, 15, 'divine'],
      ['Gemcutter\'s Prism', 'more', 0, 3, 'gcp'],
      [null, 'unknown', 0, 8, null],
      ['Forgemark', 'more', 0, 4, 'mark'],
      ['vaal', 'less', 7, 0, 'vaal']
    ])
  })
})

describe('applyStashChanges', () => {
  const divine = item('divine', 'Divine Orb')

  it('sets, adds up and removes amounts and keeps the rest', () => {
    const known = [position('divine', 12), position('vaal', 7), position('chaos', 3)]
    const update = applyStashChanges(
      [...known, position('rune', 2, 'Runes')],
      known,
      [{ item: divine, amount: 15 }, { item: divine, amount: 5 }, { item: item('vaal'), amount: 0 }],
      nowhere
    )
    expect(update.positions).toEqual([{ ...divine, amount: 20 }, position('chaos', 3), position('rune', 2, 'Runes')])
    expect(update.items).toEqual([position('chaos', 3), { ...divine, amount: 20 }])
    expect(update.skipped).toEqual([])
  })

  it('keeps what other tabs hold', () => {
    const elsewhere = new Map([['Currency:divine', 4]])
    const taken = applyStashChanges([position('divine', 14)], [position('divine', 10)], [{ item: divine, amount: 0 }], elsewhere)
    expect(taken).toEqual({ positions: [{ ...divine, amount: 4 }], items: [], skipped: [] })
    const added = applyStashChanges([position('divine', 14)], [position('divine', 10)], [{ item: divine, amount: 11 }], elsewhere)
    expect(added).toEqual({ positions: [{ ...divine, amount: 15 }], items: [{ ...divine, amount: 11 }], skipped: [] })
  })

  it('names items over the limit', () => {
    const full = Array.from({ length: MAX_PORTFOLIO_POSITIONS }, (_, index) => position(`item-${index}`, 1))
    expect(applyStashChanges(full, [], [{ item: divine, amount: 1 }], nowhere)).toMatchObject({ skipped: ['Divine Orb'], items: [] })
    expect(applyStashChanges(full, [], [{ item: divine, amount: 1 }, { item: item('item-0'), amount: 0 }], nowhere).skipped).toEqual([])
  })
})
