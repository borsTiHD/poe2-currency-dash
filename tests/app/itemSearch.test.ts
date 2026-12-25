import { describe, expect, it } from 'vitest'
import { highlightParts, searchItems } from '~/utils/itemSearch'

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

describe('highlightParts', () => {
  const marked = (text: string, query: string) => highlightParts(text, query).map(part => part.match ? `[${part.text}]` : part.text).join('')

  it('marks every word of the query without changing the text', () => {
    expect(marked('Vaal Orb', 'vaal')).toBe('[Vaal] Orb')
    expect(marked('Greater Orb of Chance', 'chan orb')).toBe('Greater [Orb] of [Chan]ce')
    expect(marked('Banana', 'an ana')).toBe('B[anana]')
    expect(marked('<b>', 'b')).toBe('<[b]>')
  })

  it('marks nothing without a match or a query', () => {
    expect(highlightParts('Vaal Orb', '  ')).toEqual([{ text: 'Vaal Orb', match: false }])
    expect(highlightParts('Vaal Orb', 'exalted')).toEqual([{ text: 'Vaal Orb', match: false }])
  })
})
