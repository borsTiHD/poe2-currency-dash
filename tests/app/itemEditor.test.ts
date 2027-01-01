import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import { parseItemText } from '~/utils/itemText'
import {
  addRow,
  buildEditorQuery,
  canSearch,
  editorFromItem,
  emptyEditor,
  labelRow,
  mergeResistances,
  removeRow,
  rowAction,
  rowLimit,
  rowTerms,
  splitResistances,
  statRow,
  totalsOf,
  withRowLimit,
  withRowOrigin,
  type ItemEditorState
} from '~/utils/itemEditor'
import { buildTradeLink } from '~/utils/tradeLink'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import { listTradeStats, matchItemMods } from '~/utils/tradeStatMatch'
import { GEAR_ITEMS } from './gearTexts'
import { CHEST_TEXT, EXAMPLE_ITEMS } from './itemTexts'

const index = buildTradeStatIndex(statFile)
const stats = listTradeStats(statFile)

function model(text: string): ItemEditorState {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  return editorFromItem(result.item, matchItemMods(result.item, index))
}

/** Query at a slider position, optionally with another selection of rows. */
function query(state: ItemEditorState, looseness = 80, { selected, ...changes }: Partial<ItemEditorState> & { selected?: string[] } = {}) {
  const rows = selected ? state.rows.map(row => ({ ...row, selected: selected.includes(row.key) })) : state.rows
  return buildEditorQuery({ ...state, looseness, rows, ...changes })
}

const modRows = (state: ItemEditorState) => state.rows.filter(row => row.group === 'mod')
const stat = (text: string) => stats.find(entry => entry.text === text)!

const itemText = (itemClass: string, ...mods: string[]) =>
  [`Item Class: ${itemClass}`, 'Rarity: Rare', 'Some Name', 'Some Base', '--------', 'Item Level: 80', '--------', ...mods].join('\n')

describe('item editor', () => {
  it('sums up the chest and leaves out what its armour already contains', () => {
    const search = model(CHEST_TEXT)
    expect(search.unmatched).toEqual([])
    expect(search.rows.filter(row => row.contained).map(row => row.text)).toEqual(['36% increased Armour, Evasion and Energy Shield', '+188 to Armour', '77% increased Armour'])
    expect(search.rows.some(row => row.contained && row.selected)).toBe(false)
    expect(search.rows.filter(row => !row.contained && !row.hidden).map(row => [row.key, row.value, row.selected])).toEqual([
      ['property.ar', 1748, true],
      ['total.life', 250, true],
      ['total.elementalResistance', 73, true],
      ['total.strength', 32, false],
      ['mod.1', 5, false],
      ['item.ilvl', 80, false],
      ['item.quality', 20, false],
      ['item.sockets', 3, false]
    ])
    expect(query(search)).toEqual({
      status: { option: 'securable' },
      filters: {
        type_filters: { filters: { rarity: { option: 'nonunique' }, category: { option: 'armour.chest' } } },
        equipment_filters: { filters: { ar: { min: 1398 } } }
      },
      stats: [{ type: 'and', filters: [
        { id: 'pseudo.pseudo_total_life', value: { min: 200 } },
        { id: 'pseudo.pseudo_total_elemental_resistance', value: { min: 58 } }
      ] }]
    })
  })

  it('starts with the values of the pasted item', () => {
    const search = model(CHEST_TEXT)
    expect(search.looseness).toBe(100)
    expect(buildEditorQuery(search)).toMatchObject({
      filters: { equipment_filters: { filters: { ar: { min: 1748 } } } },
      stats: [{ filters: [{ value: { min: 250 } }, { value: { min: 73 } }] }]
    })
  })

  it('asks for some of the mods and for the base type when wanted', () => {
    const search = model(CHEST_TEXT)
    const selected = ['total.life', 'total.elementalResistance', 'total.strength', 'item.sockets', 'item.ilvl']
    const result = query(search, 100, { baseType: 'Soldier Cuirass', selected, minMatches: 2, corrupted: 'no' })
    expect(result).toMatchObject({
      type: 'Soldier Cuirass',
      filters: {
        type_filters: { filters: { rarity: { option: 'nonunique' }, ilvl: { min: 80 } } },
        equipment_filters: { filters: { rune_sockets: { min: 3 } } },
        misc_filters: { filters: { corrupted: { option: 'false' } } }
      },
      stats: [{ type: 'count', value: { min: 2 } }]
    })
    expect((result.stats as Array<{ filters: unknown[] }>)[0]!.filters).toHaveLength(3)
    // As many as selected is the same as all of them.
    expect(query(search, 100, { selected, minMatches: 3 }).stats).toMatchObject([{ type: 'and' }])
  })

  it('treats the same text as local on weapons and global elsewhere', () => {
    expect(modRows(model(itemText('Bows', '10% increased Attack Speed', '+150 to Accuracy Rating')))).toMatchObject([
      { ids: ['explicit.stat_691932474'], contained: false, selected: true },
      { ids: ['explicit.stat_210067635'], contained: true, selected: false }
    ])
    const gloves = model(itemText('Gloves', '10% increased Attack Speed', '+150 to Accuracy Rating'))
    expect(modRows(gloves).map(row => row.ids)).toEqual([['explicit.stat_681332047'], ['explicit.stat_803737631']])
    expect(modRows(gloves).concat(modRows(model(itemText('Jewels', '15% increased Armour')))).some(row => row.contained)).toBe(false)
  })

  it('compares damage ranges by their mean and turns reduced values around', () => {
    const ring = model(itemText('Rings', 'Adds 5 to 10 Fire damage to Attacks', '15% reduced Attribute Requirements'))
    const [damage, requirements] = ring.rows
    expect(damage).toMatchObject({ value: 7.5, selected: true })
    expect(requirements).toMatchObject({ value: -15, upperBound: true, selected: false })
    expect(rowLimit(requirements!, 'max', 80)).toBe(-12)
    expect(query(ring, 80, { selected: [requirements!.key] }).stats).toMatchObject([{ filters: [{ value: { max: -12 } }] }])
  })

  it('searches uniques by name and lists unknown mods', () => {
    const unique = model(['Item Class: Belts', 'Rarity: Unique', 'Headhunter', 'Heavy Belt', '--------', 'Item Level: 80', '--------', '+50 to maximum Life', 'Grants 7 Bananas per Minute', '--------', 'A man\'s soul rules from a cavern of bone'].join('\n'))
    expect(unique.unmatched).toEqual(['Grants 7 Bananas per Minute'])
    expect(query(unique)).toEqual({ status: { option: 'securable' }, name: 'Headhunter', type: 'Heavy Belt', filters: { type_filters: { filters: { rarity: { option: 'unique' } } } } })
  })

  it.each(Object.entries({ ...EXAMPLE_ITEMS, ...GEAR_ITEMS }))('finds a stat for every mod of the example %s', (_, text) => {
    expect(model(text).unmatched).toEqual([])
  })

  it('counts mods strengthened by quality with the value the game shows', () => {
    const ring = model(GEAR_ITEMS.qualityRing)
    const valueOf = (state: ItemEditorState, label: string) => state.rows.find(row => row.label === label)
    expect(valueOf(ring, 'elementalResistance')).toMatchObject({ value: 81, baseValue: 69, min: 81, sources: ['+8% to all Elemental Resistances', '+19% to all Elemental Resistances'] })
    expect(valueOf(ring, 'coldResistance')).toMatchObject({ value: 27, baseValue: 23 })
    expect(valueOf(ring, 'life')).toMatchObject({ value: 123 })
    expect(valueOf(ring, 'life')).not.toHaveProperty('baseValue')
    expect(buildEditorQuery(ring).stats).toMatchObject([{ filters: expect.arrayContaining([{ id: 'pseudo.pseudo_total_elemental_resistance', value: { min: 81 } }]) }])
    const ruby = model(EXAMPLE_ITEMS.ring)
    expect(valueOf(ruby, 'life')).toMatchObject({ value: 120, baseValue: 100 })
    expect(modRows(ruby).find(row => row.text?.includes('per enemy killed'))).toMatchObject({ text: 'Gain 37 Life per enemy killed', value: 37, baseValue: 31, min: 37, tier: 2 })
    // Without headers nobody knows which mods are strengthened.
    const plain = GEAR_ITEMS.qualityRing.split('\n').filter(line => !line.startsWith('{')).join('\n')
    expect(valueOf(model(plain), 'elementalResistance')).toMatchObject({ value: 69 })
  })

  it('searches a mod the item has twice by its sum, like GGG Trade', () => {
    const rows = (state: ItemEditorState) => modRows(state).filter(row => row.text?.includes('Stun Threshold'))
    const shield = rows(model(GEAR_ITEMS.rareTarge))
    expect(shield).toMatchObject([{ text: '+235 to Stun Threshold', value: 235, min: 235, sources: ['+10 to Stun Threshold', '+225 to Stun Threshold'], selected: true, tier: undefined }])
    // One filter also finds the desecrated one.
    const desecrated = model(GEAR_ITEMS.rareTarge.replace('{ Suffix Modifier "of Corundum Skin"', '{ Desecrated Suffix Modifier "of Corundum Skin"'))
    expect(rows(desecrated)).toMatchObject([{ value: 235, kind: 'explicit', ids: ['explicit.stat_915769802'] }])
    // Runes have a filter of their own.
    expect(rows(model(itemText('Targes', '+40 to Stun Threshold (rune)', '{ Suffix Modifier "X" }', '+225 to Stun Threshold'))).map(row => row.value)).toEqual([40, 225])
  })

  it('adds up ranges, decimals and opposite wordings', () => {
    const joined = (...mods: string[]) => modRows(model(itemText('Rings', ...mods))).map(row => [row.text, row.value, row.upperBound, row.selected])
    expect(joined('Adds 5 to 10 Fire damage to Attacks', 'Adds 1 to 4 Fire damage to Attacks')).toEqual([['Adds 6 to 14 Fire damage to Attacks', 10, false, true]])
    expect(joined('Leech 7.41% of Physical Attack Damage as Life', 'Leech 0.1% of Physical Attack Damage as Life')).toEqual([['Leech 7.51% of Physical Attack Damage as Life', 7.51, false, true]])
    expect(joined('15% reduced Attribute Requirements', '10% reduced Attribute Requirements')).toEqual([['25% reduced Attribute Requirements', -25, true, false]])
    expect(joined('15% reduced Attribute Requirements', '20% increased Attribute Requirements')).toEqual([['5% increased Attribute Requirements', 5, false, true]])
  })

  it('does not select anointments and searches them as enchantments', () => {
    expect(modRows(model(GEAR_ITEMS.anointedAmulet))[0]).toMatchObject({ text: 'Allocates Bestial Rage', kind: 'enchant', origin: 'enchant', ids: ['enchant.stat_2954116742|10873'], selected: false })
  })

  it('finds other items than uniques by any part of their name', () => {
    const search = model(CHEST_TEXT)
    expect(query(search)).not.toHaveProperty('term')
    const named = query({ ...search, name: ' Gloom Hide ' })
    expect(named).toMatchObject({ term: 'Gloom Hide' })
    // GGG answers "Unknown item name" to anything but the exact name of a unique.
    expect(named).not.toHaveProperty('name')
    const unique = query({ ...emptyEditor(), rarity: 'unique', name: 'Headhunter' })
    expect(unique).toMatchObject({ name: 'Headhunter' })
    expect(unique).not.toHaveProperty('term')
  })

  it('searches corruptions, granted skills and jewel affinities with their own stats', () => {
    const mods = (text: string) => modRows(model(text)).map(row => [row.text, row.ids, row.value, row.selected])
    // GGG has no listing with this Spirit as an explicit mod.
    expect(mods(EXAMPLE_ITEMS.helmet)).toContainEqual(['+20 to Spirit', ['enchant.stat_3981240776'], 20, false])
    // Skills mostly come with the base type, so they start unselected.
    expect(mods(EXAMPLE_ITEMS.sword)).toContainEqual(['Grants Skill: Level 18 Blood Pool', ['skill.triggered_sand_disk_blood_ground'], 18, false])
    expect(mods(EXAMPLE_ITEMS.jewel)).toEqual([
      ['Grants Lesser Bewitchment Affinity', ['explicit.stat_1867001943|19'], undefined, false],
      ['Grants Moderate Enhancement Affinity', ['explicit.stat_3850797892|41'], undefined, false]
    ])
  })

  it('turns "fewer" into a negative value of "additional"', () => {
    const helmet = model(EXAMPLE_ITEMS.helmet)
    const surrounded = helmet.rows.find(row => row.ids[0] === 'explicit.stat_2267564181')!
    expect(surrounded).toMatchObject({ text: 'Require 3 fewer enemies to be Surrounded', value: -3, upperBound: true })
    expect(query(helmet, 100, { selected: [surrounded.key] }).stats).toEqual([{ type: 'and', filters: [{ id: 'explicit.stat_2267564181', value: { max: -3 } }] }])
  })

  it('finds mods whose wording depends on the value', () => {
    const search = model(itemText('Crossbows', 'Loads 2 additional bolts', 'Lose 5 Life per enemy killed', 'Always Poison on Hit', 'Loads an additional bolt'))
    expect(search.unmatched).toEqual([])
    expect(modRows(search).map(row => [row.ids, row.value, row.upperBound])).toEqual([
      [['explicit.stat_1967051901'], 2, false],
      [['explicit.stat_3695891184'], -5, true],
      [['explicit.stat_795138349'], 100, false],
      [['explicit.stat_1967051901'], undefined, false]
    ])
  })

  it('prefers the separate stats GGG has for some item classes', () => {
    const ids = (itemClass: string, mod: string) => modRows(model(itemText(itemClass, mod))).flatMap(row => row.ids)
    expect(ids('Charms', '20% increased Duration')).toEqual(['explicit.stat_2541588185'])
    expect(ids('Life Flasks', '20% increased Duration')).toEqual(['explicit.stat_1256719186'])
    expect(ids('Rings', '20% increased Duration')).toEqual([])
    expect(ids('Tablet', '30% increased Gold found in Map')).toEqual(['explicit.stat_1276056105'])
    expect(ids('Jewels', 'Recover 2% of maximum Mana on Kill')).toEqual(['explicit.stat_1604736568'])
    expect(ids('Rings', 'Recover 2% of maximum Mana on Kill')).not.toContain('explicit.stat_1604736568')
  })

  it('searches relics in their own group', () => {
    const relic = model(itemText('Relics', '{ Prefix Modifier "X" (Tier: 1) }', '12(9-12)% increased maximum Honour', '10% increased Movement Speed'))
    expect(relic.unmatched).toEqual([])
    expect(relic.rows.filter(row => row.ids[0]?.startsWith('sanctum.'))).not.toHaveLength(0)
    expect(relic.rows.some(row => row.ids.some(id => id.startsWith('explicit.')))).toBe(false)
  })

  it('knows when a search is not possible', () => {
    const magic = model(['Item Class: Belts', 'Rarity: Magic', 'Prime Heavy Belt', '--------', 'Item Level: 82'].join('\n'))
    expect([magic.baseType, magic.category, canSearch(magic)]).toEqual(['', 'accessory.belt', true])
    const unknown = model(['Item Class: Stackable Currency', 'Rarity: Currency', 'Divine Orb', '--------', 'Stack Size: 3/10'].join('\n'))
    expect([unknown.baseType, unknown.category, canSearch(unknown)]).toEqual(['Divine Orb', '', true])
    expect(canSearch(emptyEditor())).toBe(false)
    expect(canSearch(addRow(emptyEditor(), labelRow('item', 'ilvl')))).toBe(false)
    expect(canSearch(addRow(emptyEditor(), labelRow('total', 'life')))).toBe(true)
  })

  it('counts combined resistances and keeps small values searchable', () => {
    expect(totalsOf('#% to all Elemental Resistances')).toEqual({ elementalResistance: 3, fireResistance: 1, coldResistance: 1, lightningResistance: 1 })
    expect(totalsOf('#% to Fire and Chaos Resistances')).toEqual({ elementalResistance: 1, fireResistance: 1, chaosResistance: 1 })
    expect(totalsOf('# to Strength and Dexterity')).toEqual({ strength: 1, dexterity: 1 })
    expect(totalsOf('Minions have #% to all Elemental Resistances')).toEqual({})
    const amulet = model(itemText('Amulets', '+1 to Level of all Cold Skills'))
    expect(rowLimit(amulet.rows[0]!, 'min', 80)).toBe(1)
  })

  it('searches the elemental resistances one by one when wanted', () => {
    const search = model(CHEST_TEXT)
    const shown = (state: ItemEditorState) => state.rows.filter(row => row.group === 'total' && !row.hidden).map(row => [row.label, row.value, rowAction(state, row)])
    const ids = (state: ItemEditorState) => (query(state).stats as Array<{ filters: unknown[] }>)[0]!.filters
    expect(shown(search)).toEqual([['life', 250, null], ['elementalResistance', 73, 'split'], ['strength', 32, null]])
    const split = splitResistances(search)
    expect(shown(split)).toEqual([['life', 250, null], ['fireResistance', 34, 'merge'], ['coldResistance', 39, null], ['strength', 32, null]])
    expect(ids(split)).toEqual([
      { id: 'pseudo.pseudo_total_life', value: { min: 200 } },
      { id: 'pseudo.pseudo_total_fire_resistance', value: { min: 27 } },
      { id: 'pseudo.pseudo_total_cold_resistance', value: { min: 31 } }
    ])
    // Going back restores the former search, also after one of the parts was removed.
    expect(query(mergeResistances(split))).toEqual(query(search))
    const one = removeRow(split, 'total.fireResistance')
    expect(shown(one)[1]).toEqual(['coldResistance', 39, 'merge'])
    expect(query(mergeResistances(one))).toEqual(query(search))
    // Nothing invisible stays behind.
    expect(removeRow(one, 'total.coldResistance').rows.some(row => row.label?.endsWith('Resistance'))).toBe(false)
    expect(removeRow(search, 'total.elementalResistance').rows.some(row => row.label?.endsWith('Resistance'))).toBe(false)
  })

  it('splits a resistance added by hand and keeps an unselected one unselected', () => {
    const state = splitResistances(addRow(emptyEditor(), labelRow('total', 'elementalResistance')))
    expect(state.rows.filter(row => !row.hidden).map(row => [row.label, row.selected])).toEqual([['fireResistance', true], ['coldResistance', true], ['lightningResistance', true]])
    const search = model(CHEST_TEXT)
    const off = splitResistances({ ...search, rows: search.rows.map(row => ({ ...row, selected: false })) })
    expect(off.rows.some(row => row.selected)).toBe(false)
    expect(mergeResistances(off).rows.some(row => row.selected)).toBe(false)
    // Added again by hand, a hidden part is shown next to the sum.
    const both = addRow(search, labelRow('total', 'coldResistance'))
    expect(both.rows.filter(row => row.label?.endsWith('Resistance') && !row.hidden).map(row => row.label)).toEqual(['elementalResistance', 'coldResistance'])
  })

  it('names every explanation that applies to a row', () => {
    const terms = (state: ItemEditorState) => Object.fromEntries(state.rows.filter(row => !row.hidden).map(row => [row.label ?? row.text, rowTerms(row)]))
    const chest = terms(model(CHEST_TEXT))
    expect(chest['+188 to Armour']).toEqual(['kinds.desecrated', 'kinds.explicit', 'local'])
    expect(chest['77% increased Armour']).toEqual(['kinds.crafted', 'kinds.explicit', 'local'])
    expect(chest['5% increased maximum Life']).toEqual(['kinds.rune'])
    expect(chest.life).toEqual(['groups.total'])
    expect([chest.ar, chest.ilvl]).toEqual([[], []])
    // A sum also explains the special mods in it.
    const text = CHEST_TEXT.replace('{ Suffix Modifier "of the Ice"', '{ Desecrated Suffix Modifier "of the Ice"')
    expect(text).not.toBe(CHEST_TEXT)
    const search = model(text)
    expect(terms(search).elementalResistance).toEqual(['groups.total', 'kinds.desecrated'])
    expect(terms(splitResistances(search))).toMatchObject({ coldResistance: ['groups.total', 'kinds.desecrated'], fireResistance: ['groups.total'] })
    // Added by hand, only the searched kind is known.
    const local = statRow(stats.find(stat => stat.text === '# to Armour (Local)')!, [])
    expect(rowTerms(local)).toEqual(['kinds.explicit', 'local'])
    expect(rowTerms(withRowOrigin(local, 'fractured'))).toEqual(['kinds.fractured', 'local'])
  })

  it('moves limits set by hand along with the slider', () => {
    const life = withRowLimit(labelRow('total', 'life'), 'min', 100, 80)
    expect([50, 80, 100].map(looseness => rowLimit(life, 'min', looseness))).toEqual([62, 100, 125])
    // A range keeps its order, decimals are kept as typed.
    const range = withRowLimit(withRowLimit(life, 'max', 100, 80), 'min', 99.5, 80)
    for (const looseness of [50, 65, 80, 95, 110]) expect(rowLimit(range, 'min', looseness)!).toBeLessThanOrEqual(rowLimit(range, 'max', looseness)!)
    expect(rowLimit(range, 'min', 80)).toBe(99.5)
    // Lower minimums find more, also below zero.
    const negative = withRowLimit(labelRow('total', 'chaosResistance'), 'min', -10, 100)
    expect(rowLimit(negative, 'min', 80)).toBe(-13)
    expect(rowLimit(withRowLimit(labelRow('item', 'ilvl'), 'min', 82, 80), 'min', 50)).toBe(82)
    expect(rowLimit(withRowLimit(life, 'min', undefined, 80), 'min', 80)).toBeUndefined()
  })

  it('reads every typed limit back unchanged at any slider position', () => {
    for (let looseness = 50; looseness <= 110; looseness += 5) {
      for (const value of [1, 2, 7, 33, 0.29, 1.15, 1398, -3, -17, 0]) {
        for (const row of [labelRow('total', 'life'), labelRow('property', 'reload_time')]) {
          expect(rowLimit(withRowLimit(row, 'min', value, looseness), 'min', looseness)).toBe(value)
          expect(rowLimit(withRowLimit(row, 'max', value, looseness), 'max', looseness)).toBe(value)
        }
      }
    }
  })

  it('adds mods by hand and searches one kind only when wanted', () => {
    let state = { ...emptyEditor(), category: 'accessory.ring' }
    state = addRow(state, statRow(stat('# to maximum Life'), state.rows))
    state = addRow(state, statRow(stat('#% increased Rarity of Items found'), state.rows))
    // The same mod again only selects the existing row.
    state = addRow({ ...state, rows: state.rows.map(row => ({ ...row, selected: false })) }, statRow(stat('# to maximum Life'), state.rows))
    expect(state.rows.map(row => [row.key, row.origin, row.selected])).toEqual([['mod.0', 'explicit', true], ['mod.1', 'explicit', false]])
    const fractured = withRowOrigin(withRowLimit(state.rows[0]!, 'min', 80, 100), 'fractured')
    expect(buildEditorQuery({ ...state, rows: [withRowLimit(fractured, 'max', 120, 100)] })).toEqual({
      status: { option: 'securable' },
      filters: { type_filters: { filters: { category: { option: 'accessory.ring' } } } },
      stats: [{ type: 'and', filters: [{ id: 'fractured.stat_3299347043', value: { min: 80, max: 120 } }] }]
    })
    expect(withRowOrigin(fractured, 'skill')).toBe(fractured)
  })

  it('builds the link in the format of the server', async () => {
    const link = await buildTradeLink('Conquerors of Wraeclast', { type: 'Heavy Belt' })
    expect(link).toMatch(/^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Conquerors%20of%20Wraeclast\/[\w-]+$/)
    expect(JSON.parse(gunzipSync(Buffer.from(link.split('/').at(-1)!, 'base64url')).toString('utf8'))).toEqual({ type: 'Heavy Belt' })
  })
})
