import { describe, expect, it } from 'vitest'
import { MAX_PORTFOLIO_POSITIONS, type PortfolioPosition } from '~/utils/portfolio'
import type { ResolvedLine } from '~/utils/rates'
import { applyStashChanges, buildStashRows } from '~/utils/stashImport'
import { CURRENCY_LAYOUT } from '~/utils/stashLayouts'
import type { StashStack } from '~/utils/stashScan'

const line = (id: string, name: string): ResolvedLine => ({ id, name, type: 'Currency', primaryValue: 1, sparkline: [] })
const lines = [line('divine', 'Divine Orb'), line('chaos', 'Chaos Orb'), line('gcp', 'Gemcutter\'s Prism'), line('vaal', 'Vaal Orb')]
const position = (id: string, amount: number, type: PortfolioPosition['type'] = 'Currency'): PortfolioPosition => ({ type, id, amount })

function stack(name: string | null, count: number | null, uncertain = false): StashStack {
  const slot = CURRENCY_LAYOUT.slots.find(item => item.name === name)!
  return { slot, count, uncertain, box: { x: 0, y: 0, size: 70 } }
}

describe('buildStashRows', () => {
  it('compares the tab with the portfolio', () => {
    const rows = buildStashRows(
      CURRENCY_LAYOUT,
      [stack('Divine Orb', 15), stack('Chaos Orb', 20), stack('Gemcutter\'s Prism', 3), stack('Orb of Alchemy', 54), stack(null, 8)],
      lines,
      [position('divine', 12), position('chaos', 20), position('vaal', 7), position('rune', 2, 'Runes')]
    )
    expect(rows.map(row => [row.name, row.kind, row.previous, row.count, row.item?.id ?? null])).toEqual([
      ['Chaos Orb', 'same', 20, 20, 'chaos'],
      ['Orb of Alchemy', 'added', null, 54, null],
      ['Vaal Orb', 'emptied', 7, null, 'vaal'],
      ['Divine Orb', 'changed', 12, 15, 'divine'],
      ['Gemcutter\'s Prism', 'added', null, 3, 'gcp'],
      [null, 'free', null, 8, null]
    ])
  })
})

describe('applyStashChanges', () => {
  const divine = { type: 'Currency' as const, id: 'divine', name: 'Divine Orb' }

  it('sets, adds up and removes amounts and keeps other positions', () => {
    const { positions, skipped } = applyStashChanges(
      [position('divine', 12), position('vaal', 7), position('rune', 2, 'Runes')],
      [{ item: divine, amount: 15 }, { item: divine, amount: 5 }, { item: { type: 'Currency', id: 'vaal' }, amount: null }]
    )
    expect(positions).toEqual([{ ...divine, amount: 20 }, position('rune', 2, 'Runes')])
    expect(skipped).toEqual([])
  })

  it('names items over the limit', () => {
    const full = Array.from({ length: MAX_PORTFOLIO_POSITIONS }, (_, index) => position(`item-${index}`, 1))
    expect(applyStashChanges(full, [{ item: divine, amount: 1 }]).skipped).toEqual(['Divine Orb'])
    expect(applyStashChanges(full, [{ item: { type: 'Currency', id: 'item-0' }, amount: null }, { item: divine, amount: 1 }]).skipped).toEqual([])
  })
})
