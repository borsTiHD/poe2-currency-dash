import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import { addRow, buildEditorQuery, editorFromItem, emptyEditor, mergeResistances, removeRow, splitResistances, statRow, withRowLimit, withRowOrigin, type ItemEditorState } from '~/utils/itemEditor'
import { editorFromHash, editorFromQuery, editorToHash, isEditorHash, linkedItemText, packedItemOf } from '~/utils/itemEditorLink'
import { buildItemPreview } from '~/utils/itemPreview'
import { MAX_ITEM_TEXT_LENGTH, parseItemText } from '~/utils/itemText'
import { priceCheckSearch } from '~/utils/priceCheck'
import { packText, unpackText } from '~/utils/textPacking'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import { listTradeStats, matchItemMods } from '~/utils/tradeStatMatch'
import { GEAR_ITEMS } from './gearTexts'
import { CHEST_TEXT, EXAMPLE_ITEMS } from './itemTexts'

const index = buildTradeStatIndex(statFile)
const list = { index, stats: listTradeStats(statFile) }
const { stats } = list

/** Pasted item with the slider at 80 %, so the link has to carry its position. */
function model(text: string): ItemEditorState {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  return { ...editorFromItem(result.item, matchItemMods(result.item, index), text.trim()), looseness: 80 }
}

/** What somebody sees who opens the link of a search. */
async function share(state: ItemEditorState): Promise<ItemEditorState> {
  const hash = editorToHash(state, await packText(linkedItemText(state)))
  return editorFromHash(hash, list, await unpackText(packedItemOf(hash), MAX_ITEM_TEXT_LENGTH))!
}

const comparable = (state: ItemEditorState) => ({ ...state, item: { ...state.item, source: linkedItemText(state) }, rows: state.rows.map(row => ({ ...row, hidden: row.hidden ?? false, selected: row.hidden ? undefined : row.selected })) })

describe('links of the item editor', () => {
  it.each(Object.entries({ ...EXAMPLE_ITEMS, ...GEAR_ITEMS, chest2: CHEST_TEXT }))('keeps the search of the example %s', (_, text) => {
    const state = model(text)
    const all = { ...state, rows: state.rows.map(row => ({ ...row, selected: true })) }
    for (const search of [state, all, { ...all, minMatches: 2, corrupted: 'yes' as const, looseness: 65 }]) {
      const opened = editorFromHash(editorToHash(search), list)!
      expect(opened.unmatched).toEqual([])
      expect(buildEditorQuery(opened)).toEqual(buildEditorQuery(search))
    }
  })

  it.each(Object.entries({ ...EXAMPLE_ITEMS, ...GEAR_ITEMS, chest2: CHEST_TEXT }))('shares the whole editor of the example %s', async (_, text) => {
    const state = model(text)
    expect(comparable(await share(state))).toEqual(comparable(state))
    const inverted = { ...state, looseness: 65, corrupted: 'no' as const, rows: state.rows.map(row => ({ ...row, selected: !row.selected })) }
    expect(comparable(await share(inverted))).toEqual(comparable(inverted))
    // The slider still starts from the values of the item.
    expect(buildEditorQuery({ ...await share(inverted), looseness: 100 })).toEqual(buildEditorQuery({ ...inverted, looseness: 100 }))
  })

  it('shares changes by hand', async () => {
    let state = splitResistances(model(CHEST_TEXT))
    expect(comparable(await share(state))).toEqual(comparable(state))
    expect(mergeResistances(await share(state)).rows.find(row => row.key === 'total.elementalResistance')).toMatchObject({ value: 73, hidden: false })

    state = removeRow(state, 'total.life')
    state = { ...state, rows: state.rows.map(row => row.key === 'total.strength' ? withRowLimit(withRowLimit(row, 'min', 30, 80), 'max', 40, 80) : row) }
    const row = state.rows.find(entry => Object.keys(entry.origins ?? {}).length > 1)!
    const other = Object.keys(row.origins!).find(kind => kind !== row.origin) as typeof row.origin
    state = { ...state, rows: state.rows.map(entry => entry === row ? withRowOrigin(row, other!) : entry) }
    const mod = stats.find(stat => stat.text === '#% increased Attack Speed')!
    state = addRow(state, { ...withRowLimit(statRow(mod, state.rows), 'min', 8, 80), selected: false })
    const opened = await share(state)
    expect(opened.rows.map(entry => entry.key)).toEqual(state.rows.map(entry => entry.key))
    expect(opened.rows.find(entry => entry.key === row.key)).toMatchObject({ origin: other, text: row.text })
    expect(opened.rows.at(-1)).toMatchObject({ text: '#% increased Attack Speed', selected: false, min: 10 })
    expect(buildEditorQuery(opened)).toEqual(buildEditorQuery(state))
    const parsed = parseItemText(opened.item!.source!)
    if (!parsed.ok) throw new Error(parsed.problem)
    const pasted = { item: parsed.item, mods: matchItemMods(parsed.item, index) }
    expect(buildItemPreview(opened, pasted)).toEqual(buildItemPreview(state, pasted))
  })

  it('opens links from before quality and anointments were read', () => {
    // The limits and the selection of the link count, the values come from the item.
    const ring = editorFromHash('#search&class=accessory.ring&rarity=nonunique&f=total.elementalResistance:69&h=total.coldResistance:23', list, GEAR_ITEMS.qualityRing)!
    expect(ring.rows[0]).toMatchObject({ key: 'total.elementalResistance', value: 81, selected: true })
    expect(buildEditorQuery(ring).stats).toEqual([{ type: 'and', filters: [{ id: 'pseudo.pseudo_total_elemental_resistance', value: { min: 69 } }] }])
    const amulet = editorFromHash('#search&class=accessory.amulet&f=explicit.stat_2954116742|10873', list, GEAR_ITEMS.anointedAmulet)!
    expect(amulet).toMatchObject({ unmatched: [], rows: [{ text: 'Allocates Bestial Rage', kind: 'enchant', origin: 'explicit', selected: true }] })
  })

  it('keeps both conditions of links that have one mod twice', () => {
    const filters = [{ id: 'explicit.stat_915769802', value: { min: 10 } }, { id: 'explicit.stat_915769802', value: { min: 225 } }]
    const hash = '#search&class=armour.targe&f=explicit.stat_915769802:10&f=explicit.stat_915769802:225'
    for (const item of [null, GEAR_ITEMS.rareTarge]) {
      const opened = editorFromHash(hash, list, item)!
      expect(buildEditorQuery(opened).stats).toEqual([{ type: 'and', filters }])
      expect(new Set(opened.rows.map(row => row.key)).size).toBe(2)
      expect(editorToHash(opened)).toBe(hash)
    }
    expect(buildEditorQuery(editorFromHash(hash, null)!).stats).toEqual([{ type: 'and', filters }])
  })

  it('keeps links short and leaves out the note of the owner', async () => {
    const state = model(`${CHEST_TEXT}--------\nNote: ~price 5 divine\n`)
    const hash = editorToHash(state, await packText(linkedItemText(state)))
    expect(hash).toMatch(/^#[\w&=.:,-]+$/)
    expect(hash.length).toBeLessThan(1500)
    expect(await unpackText(packedItemOf(hash), MAX_ITEM_TEXT_LENGTH)).not.toContain('divine')
  })

  it('survives a broken item in a link', async () => {
    expect(await unpackText('%%%', 100)).toBeNull()
    expect(await unpackText('AAAA', 100)).toBeNull()
    expect(await unpackText((await packText('a'.repeat(5000)))!, 4000)).toBeNull()
    expect(await unpackText((await packText('Ä – 5 €'))!, 100)).toBe('Ä – 5 €')
    for (const text of [null, '', 'no item']) expect(editorFromHash('#search&scale=999&o=total.life:50', list, text)).toMatchObject({ item: undefined, looseness: 110, rows: [{ key: 'total.life', selected: false }] })
    // Without the list the text stays, so the link is still complete afterwards.
    expect(editorFromHash('#search&f=total.life:50', null, CHEST_TEXT)).toMatchObject({ item: { name: 'Gloom Hide', source: CHEST_TEXT }, rows: [{ key: 'total.life' }] })
  })

  it('names every option with its limits', () => {
    const hash = editorToHash(model(CHEST_TEXT))
    expect(hash).toMatch(/^#search&class=armour\.chest&rarity=nonunique&scale=80&f=property\.ar:1398&f=total\.life:200&f=total\.elementalResistance:58&h=total\.fireResistance:27&h=total\.coldResistance:31&o=total\.strength:25&o=/)
    expect(isEditorHash(hash)).toBe(true)
    expect(isEditorHash('#other')).toBe(false)
  })

  it('escapes names and survives broken links', () => {
    const state = { ...emptyEditor(), name: 'A & B = 100%#1', baseType: 'Heavy Belt' }
    expect(editorFromHash(editorToHash(state), list)).toMatchObject({ name: 'A & B = 100%#1', baseType: 'Heavy Belt' })
    expect(editorFromHash('#other', list)).toBeNull()
    expect(editorFromHash('#search&name=%E0%A4%A&class=nope&rarity=x&match=-3&f=&f=total.life:abc&f=explicit.stat_0:5&f=<b>:1&=&x', list)).toMatchObject({
      name: '%E0%A4%A', category: '', rarity: 'any', minMatches: 0, unmatched: ['explicit.stat_0', '<b>'], rows: [{ key: 'total.life' }]
    })
    const many = Array.from({ length: 50 }, (_, i) => `f=${Object.values(stats[i]!.origins)[0]!.join(',')}`).join('&')
    expect(editorFromHash(`#search&${many}`, list)!.rows).toHaveLength(30)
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
