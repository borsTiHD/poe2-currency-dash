import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import { buildEditorQuery, editorFromItem, emptyEditor, type ItemEditorState } from '~/utils/itemEditor'
import { editorFromHash, editorFromQuery, editorToHash, isEditorHash } from '~/utils/itemEditorLink'
import { parseItemText } from '~/utils/itemText'
import { priceCheckSearch } from '~/utils/priceCheck'
import { buildTradeStatIndex, listTradeStats, matchItemMods } from '~/utils/tradeStatMatch'
import { CHEST_TEXT, EXAMPLE_ITEMS } from './itemTexts'

const index = buildTradeStatIndex(statFile)
const stats = listTradeStats(statFile)

function model(text: string): ItemEditorState {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  return editorFromItem(result.item, matchItemMods(result.item, index))
}

describe('links of the item editor', () => {
  it.each(Object.entries({ ...EXAMPLE_ITEMS, chest2: CHEST_TEXT }))('keeps the search of the example %s', (_, text) => {
    const state = model(text)
    const all = { ...state, rows: state.rows.map(row => ({ ...row, selected: true })) }
    for (const search of [state, all, { ...all, minMatches: 2, corrupted: 'yes' as const, looseness: 65 }]) {
      const opened = editorFromHash(editorToHash(search), stats)!
      expect(opened.unmatched).toEqual([])
      expect(buildEditorQuery(opened)).toEqual(buildEditorQuery(search))
    }
  })

  it('contains the search, but not the item', () => {
    const hash = editorToHash(model(CHEST_TEXT))
    expect(hash).toBe('#search&class=armour.chest&rarity=nonunique&f=property.ar:1398&f=total.life:200&f=total.elementalResistance:58')
    expect(isEditorHash(hash)).toBe(true)
    expect(isEditorHash('#other')).toBe(false)
  })

  it('escapes names and survives broken links', () => {
    const state = { ...emptyEditor(), name: 'A & B = 100%#1', baseType: 'Heavy Belt' }
    expect(editorFromHash(editorToHash(state), stats)).toMatchObject({ name: 'A & B = 100%#1', baseType: 'Heavy Belt' })
    expect(editorFromHash('#other', stats)).toBeNull()
    expect(editorFromHash('#search&name=%E0%A4%A&class=nope&rarity=x&match=-3&f=&f=total.life:abc&f=explicit.stat_0:5&f=<b>:1&=&x', stats)).toMatchObject({
      name: '%E0%A4%A', category: '', rarity: 'any', minMatches: 0, unmatched: ['explicit.stat_0', '<b>'], rows: [{ key: 'total.life', min: undefined }]
    })
    const many = Array.from({ length: 50 }, (_, i) => `f=${Object.values(stats[i]!.origins)[0]!.join(',')}`).join('&')
    expect(editorFromHash(`#search&${many}`, stats)!.rows).toHaveLength(30)
  })

  it('still searches when the list could not be loaded', () => {
    const opened = editorFromHash('#search&class=accessory.ring&f=explicit.stat_3299347043:100', null)!
    expect(opened.rows).toMatchObject([{ text: 'explicit.stat_3299347043', hasValue: true }])
    expect(buildEditorQuery(opened).stats).toEqual([{ type: 'and', filters: [{ id: 'explicit.stat_3299347043', value: { min: 100 } }] }])
  })

  it('opens links of the former form', () => {
    expect(buildEditorQuery(editorFromQuery({ league: 'Standard', baseType: ' Heavy Belt ', rarity: 'any', minItemLevel: '82', minQuality: '20' })!)).toEqual({
      status: { option: 'securable' }, type: 'Heavy Belt', filters: { type_filters: { filters: { ilvl: { min: 82 }, quality: { min: 20 } } } }
    })
    // Without a rarity these links meant normal items.
    expect(editorFromQuery({ baseType: 'Heavy Belt', minItemLevel: 'abc' })).toMatchObject({ rarity: 'normal', rows: [] })
    expect(editorFromQuery({ league: 'Standard' })).toBeNull()
  })
})

describe('search of the price check', () => {
  it('compares pasted items with known prices by their own rarity and base type', () => {
    expect(priceCheckSearch(model(CHEST_TEXT))).toMatchObject({ criteria: { baseType: 'Soldier Cuirass', name: undefined, rarity: 'rare' } })
    expect(priceCheckSearch(null)).toBeNull()
    expect(priceCheckSearch({ ...emptyEditor(), name: 'Headhunter' })).toMatchObject({ query: { term: 'Headhunter' }, criteria: { name: 'Headhunter' } })
    expect(priceCheckSearch(emptyEditor())).toBeNull()
    expect(priceCheckSearch(editorFromQuery({ baseType: 'Heavy Belt', minItemLevel: '82' }))).toMatchObject({
      title: 'Heavy Belt', criteria: { baseType: 'Heavy Belt', rarity: 'normal', minItemLevel: 82 }
    })
  })
})
