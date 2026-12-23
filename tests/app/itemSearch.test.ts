import { describe, expect, it } from 'vitest'
import { searchItems } from '~/utils/itemSearch'

const ITEMS = [
  { label: 'Ancient Vaal Relic', description: 'Fragments' },
  { label: 'Greed\'s Embrace', description: 'Unique armours · Vaal Cuirass' },
  { label: 'Medvaal', description: 'Currency' },
  { label: 'Orb of Chance', description: 'Currency' },
  { label: 'Vaal Orb', description: 'Currency' }
]

function labels(query: string): string[] {
  return searchItems(ITEMS, query).map(item => item.label)
}

describe('searchItems', () => {
  it('lists names starting with the term first and description matches last', () => {
    expect(labels('VAAL ')).toEqual(['Vaal Orb', 'Ancient Vaal Relic', 'Medvaal', 'Greed\'s Embrace'])
  })

  it('matches words in any order over name and description', () => {
    expect(labels('orb vaal')).toEqual(['Vaal Orb'])
    expect(labels('currency chance')).toEqual(['Orb of Chance'])
    expect(labels('nothing')).toEqual([])
  })

  it('keeps the list unchanged without a term', () => {
    expect(searchItems(ITEMS, ' ')).toBe(ITEMS)
  })
})
