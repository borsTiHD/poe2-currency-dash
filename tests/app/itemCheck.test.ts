import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import { gearWishSearch, readGearWish } from '~/utils/gearWish'
import { checkItem } from '~/utils/itemCheck'
import { editorFromItem, emptyEditor, labelRow, mergeResistances, splitResistances, statRow, withRowLimits, type EditorRowGroup, type EditorRowLabel, type ItemEditorRow, type ItemEditorState } from '~/utils/itemEditor'
import type { PastedItem } from '~/utils/itemPreview'
import { parseItemText, type ItemModKind } from '~/utils/itemText'
import { listTradeStats, matchItemMods } from '~/utils/tradeStatMatch'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const list = { index: buildTradeStatIndex(statFile), stats: listTradeStats(statFile) }
const read = (text: string): PastedItem => {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  return { item: result.item, mods: matchItemMods(result.item, list.index) }
}
const search = (changes: Partial<ItemEditorState>): ItemEditorState => ({ ...emptyEditor(), ...changes })
const limit = (group: EditorRowGroup, label: EditorRowLabel, min?: number, max?: number) => withRowLimits(labelRow(group, label), min, max, 100)
const total = (label: EditorRowLabel, min?: number, max?: number) => limit('total', label, min, max)
function mod(text: string, min?: number, max?: number, kind?: ItemModKind): ItemEditorRow {
  const stat = list.stats.find(entry => entry.text === text)
  if (!stat) throw new Error(text)
  return withRowLimits(statRow(stat, [], kind), min, max, 100)
}
const check = (text: string, ...rows: ItemEditorRow[]) => checkItem(read(text), search({ rows: rows.map((row, at) => ({ ...row, key: `${row.key}.${at}` })) }))
const statuses = (text: string, ...rows: ItemEditorRow[]) => check(text, ...rows).conditions.map(({ status }) => status)

const WITH = (lines: string) => `Item Class: Helmets\nRarity: Rare\nGrim Crown\nIron Greathelm\n--------\nArmour: 100\n--------\nItem Level: 80\n--------\n${lines}`

describe('item against a search', () => {
  it('is met by the item the search was made from, for every example', () => {
    for (const [name, text] of Object.entries({ ...GEAR_ITEMS, ...EXAMPLE_ITEMS, ...TWIN_SWORDS })) {
      const pasted = read(text)
      const own = editorFromItem(pasted.item, pasted.mods, text)
      const stored = readGearWish(gearWishSearch(own), list)
      for (const state of [own, stored ?? own]) {
        const result = checkItem(pasted, state)
        expect(result.conditions.filter(({ key, status }) => !key.startsWith('unmatched') && status !== 'met'), name).toEqual([])
        expect(result.traits, name).toEqual([])
        expect(result.status, name).toBe(state.unmatched.length ? 'unclear' : 'met')
      }
    }
  })

  it('names value, limit and number of met conditions', () => {
    const result = check(EXAMPLE_ITEMS.boots, total('life', 120), total('movementSpeed', 30), total('chaosResistance', 20), total('fireResistance', 10), limit('property', 'ev', 500))
    expect(result.conditions.map(({ label, value, min, status }) => [label, value, min, status])).toEqual([
      ['life', 150, 120, 'met'],
      ['movementSpeed', 35, 30, 'met'],
      ['chaosResistance', undefined, 20, 'missed'],
      ['fireResistance', 9, 10, 'missed'],
      ['ev', 416, 500, 'missed']
    ])
    expect(result).toMatchObject({ met: 2, status: 'missed' })
  })

  it('only counts what the search asks for', () => {
    const unselected = { ...total('chaosResistance', 20), selected: false }
    expect(check(EXAMPLE_ITEMS.boots, unselected, total('life', 120))).toMatchObject({ met: 1, status: 'met', conditions: [{ label: 'life' }] })
  })

  it('adds up resistances like GGG, as a sum or in parts', () => {
    // 6 lightning, 44 cold and 9 fire.
    const sum = search({ rows: [total('elementalResistance', 59)] })
    const conditions = (state: ItemEditorState) => checkItem(read(EXAMPLE_ITEMS.boots), state).conditions.map(({ label, value, status }) => [label, value, status])
    expect(conditions(sum)).toEqual([['elementalResistance', 59, 'met']])
    expect(conditions(search({ rows: [total('elementalResistance', 60)] }))).toEqual([['elementalResistance', 59, 'missed']])
    expect(conditions(splitResistances(sum)).map(([label, value]) => [label, value])).toEqual([['fireResistance', 9], ['coldResistance', 44], ['lightningResistance', 6]])
    expect(conditions(mergeResistances(splitResistances(sum)))).toEqual([['elementalResistance', 59, 'met']])
  })

  it('takes upper limits, ranges and the slider into account', () => {
    expect(statuses(EXAMPLE_ITEMS.boots, total('life', undefined, 149), total('life', undefined, 150), total('life', 140, 160), total('life', 100, 140))).toEqual(['missed', 'met', 'met', 'missed'])
    const loose = { ...search({ rows: [total('life', 160)] }), looseness: 90 }
    expect(checkItem(read(EXAMPLE_ITEMS.boots), loose).conditions[0]).toMatchObject({ min: 144, status: 'met' })
  })

  it('finds mods by what they do, whatever brought them onto the item', () => {
    // Desecrated on the item, GGG finds it as an ordinary one, too.
    expect(statuses(EXAMPLE_ITEMS.boots, mod('#% increased Evasion Rating (Local)', 40))).toEqual(['met'])
    expect(statuses(EXAMPLE_ITEMS.boots, mod('#% increased Attack Speed', 5))).toEqual(['missed'])
    expect(check(GEAR_ITEMS.rareBelt, mod('#% increased Charm Effect Duration')).conditions).toMatchObject([{ status: 'met', found: true }])
  })

  it('never calls something missing that it cannot judge', () => {
    const rune = WITH('+30 to maximum Life (rune)\n--------\n{ Prefix Modifier "Robust" (Tier: 5) — Life }\n+80 to maximum Life')
    expect(check(rune, total('life', 100)).conditions).toMatchObject([{ status: 'unclear', value: 80, otherValue: 110 }])
    expect(statuses(rune, total('life', 80), total('life', 120))).toEqual(['met', 'missed'])
    expect(statuses(WITH('+30 to maximum Life (rune)'), total('life', 20), total('life'), total('life', 40))).toEqual(['unclear', 'unclear', 'missed'])
    const strange = WITH('{ Prefix Modifier "New" (Tier: 1) }\n12% more of something nobody knows')
    expect(statuses(strange, mod('#% increased Attack Speed', 5), total('mana', 5))).toEqual(['unclear', 'missed'])
    expect(statuses(`${WITH('Unidentified')}`, total('life', 5), mod('#% increased Attack Speed', 5), limit('property', 'ar', 90))).toEqual(['unclear', 'unclear', 'met'])
    const all = WITH('{ Suffix Modifier "of All" (Tier: 1) — Attribute }\n+10 to all Attributes')
    expect(statuses(all, total('strength', 5), total('strength', 20), total('allAttributes', 10))).toEqual(['unclear', 'missed', 'met'])
    // Helmets have no attack speed of their own.
    expect(statuses(strange, limit('property', 'aps', 1.2))).toEqual(['unclear'])
    const unread = checkItem(read(EXAMPLE_ITEMS.boots), search({ rows: [total('life', 100)], unmatched: ['Something old'] }))
    expect(unread).toMatchObject({ met: 1, status: 'unclear', conditions: [{ status: 'met' }, { status: 'unclear', text: 'Something old' }] })
  })

  it('follows "at least some of them"', () => {
    const rows = [total('life', 100), total('mana', 100), total('movementSpeed', 30)]
    const withMin = (minMatches: number) => checkItem(read(EXAMPLE_ITEMS.boots), search({ rows, minMatches }))
    expect(withMin(2)).toMatchObject({ met: 2, minMatches: 2, status: 'met' })
    expect(withMin(0)).toMatchObject({ met: 2, minMatches: 0, status: 'missed' })
    // The values of the item itself are never optional.
    expect(checkItem(read(EXAMPLE_ITEMS.boots), search({ rows: [...rows, limit('property', 'ev', 999)], minMatches: 2 })).status).toBe('missed')
  })

  it('compares what the item is', () => {
    const traits = (changes: Partial<ItemEditorState>, text = EXAMPLE_ITEMS.boots) => checkItem(read(text), search(changes)).traits.map(({ trait, status }) => `${trait} ${status}`)
    expect(traits({ category: 'armour.boots', rarity: 'nonunique', corrupted: 'yes' })).toEqual([])
    expect(traits({ category: 'armour.gloves', rarity: 'unique', corrupted: 'no', name: 'Wanderlust' })).toEqual(['class missed', 'name missed', 'rarity missed', 'corrupted missed'])
    expect(traits({ baseType: 'dragonscale boots', category: 'armour.gloves', name: 'hoof dragon' })).toEqual([])
    expect(traits({ baseType: 'Wrapped Sandals' })).toEqual(['baseType missed'])
    expect(traits({ name: 'Greentusk', rarity: 'unique', baseType: 'Sanctuary Sword' }, TWIN_SWORDS.first)).toEqual([])
    expect(traits({ name: 'Doom' }, WITH('Unidentified'))).toEqual(['name unclear'])
  })
})
