import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import { parseItemText } from '~/utils/itemText'
import { buildItemSearch, buildItemTradeQuery, canSearch, filterLimit, totalsOf, type ItemSearchModel, type ItemSearchOptions } from '~/utils/tradeItemSearch'
import { buildTradeLink } from '~/utils/tradeLink'
import { buildTradeStatIndex, matchItemMods } from '~/utils/tradeStatMatch'
import { CHEST_TEXT, EXAMPLE_ITEMS } from './itemTexts'

const index = buildTradeStatIndex(statFile)

function model(text: string): ItemSearchModel {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  return buildItemSearch(result.item, matchItemMods(result.item, index))
}

function query(search: ItemSearchModel, looseness = 80, options: Partial<ItemSearchOptions> = {}) {
  return buildItemTradeQuery(search, {
    scope: 'category',
    corrupted: 'any',
    selected: new Set(search.filters.filter(filter => filter.selected).map(filter => filter.key)),
    limits: Object.fromEntries(search.filters.map(filter => [filter.key, filterLimit(filter, looseness)])),
    ...options
  })
}

const itemText = (itemClass: string, ...mods: string[]) =>
  [`Item Class: ${itemClass}`, 'Rarity: Rare', 'Some Name', 'Some Base', '--------', 'Item Level: 80', '--------', ...mods].join('\n')

describe('item search of the price check', () => {
  it('sums up the chest and leaves out what its armour already contains', () => {
    const search = model(CHEST_TEXT)
    expect(search.unmatched).toEqual([])
    expect(search.contained).toEqual(['36% increased Armour, Evasion and Energy Shield', '+188 to Armour', '77% increased Armour'])
    expect(search.filters.map(filter => [filter.key, filter.value, filter.selected])).toEqual([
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

  it('asks for some of the mods and for the base type when wanted', () => {
    const search = model(CHEST_TEXT)
    const selected = new Set(['total.life', 'total.elementalResistance', 'total.strength', 'item.sockets', 'item.ilvl'])
    const result = query(search, 100, { scope: 'base', selected, minMatches: 2, corrupted: 'no' })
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
    expect(model(itemText('Bows', '10% increased Attack Speed', '+150 to Accuracy Rating'))).toMatchObject({
      contained: ['10% increased Attack Speed'],
      filters: [{ ids: ['explicit.stat_691932474'] }, { key: 'item.ilvl' }]
    })
    const gloves = model(itemText('Gloves', '10% increased Attack Speed', '+150 to Accuracy Rating'))
    expect(gloves.contained).toEqual([])
    expect(gloves.filters.filter(filter => filter.group === 'mod').map(filter => filter.ids)).toEqual([['explicit.stat_681332047'], ['explicit.stat_803737631']])
    expect(model(itemText('Jewels', '15% increased Armour')).contained).toEqual([])
  })

  it('compares damage ranges by their mean and turns reduced values around', () => {
    const ring = model(itemText('Rings', 'Adds 5 to 10 Fire damage to Attacks', '15% reduced Attribute Requirements'))
    const [damage, requirements] = ring.filters
    expect(damage).toMatchObject({ value: 7.5, selected: true })
    expect(requirements).toMatchObject({ value: -15, upperBound: true, selected: false })
    expect(filterLimit(requirements!, 80)).toBe(-12)
    expect(query(ring, 80, { selected: new Set([requirements!.key]) }).stats).toMatchObject([{ filters: [{ value: { max: -12 } }] }])
  })

  it('searches uniques by name and lists unknown mods', () => {
    const unique = model(['Item Class: Belts', 'Rarity: Unique', 'Headhunter', 'Heavy Belt', '--------', 'Item Level: 80', '--------', '+50 to maximum Life', 'Grants 7 Bananas per Minute', '--------', 'A man\'s soul rules from a cavern of bone'].join('\n'))
    expect(unique.unmatched).toEqual([{ kind: 'explicit', text: 'Grants 7 Bananas per Minute' }])
    expect(query(unique)).toEqual({ status: { option: 'securable' }, name: 'Headhunter', type: 'Heavy Belt', filters: { type_filters: { filters: { rarity: { option: 'unique' } } } } })
  })

  it.each(Object.entries(EXAMPLE_ITEMS))('finds a stat for every mod of the example %s', (_, text) => {
    expect(model(text).unmatched).toEqual([])
  })

  it('searches corruptions, granted skills and jewel affinities with their own stats', () => {
    const mods = (text: string) => model(text).filters.filter(filter => filter.group === 'mod')
      .map(filter => [filter.text, filter.ids, filter.value, filter.selected])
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
    const surrounded = helmet.filters.find(filter => filter.ids[0] === 'explicit.stat_2267564181')!
    expect(surrounded).toMatchObject({ text: 'Require 3 fewer enemies to be Surrounded', value: -3, upperBound: true })
    expect(query(helmet, 100, { selected: new Set([surrounded.key]) }).stats).toEqual([{ type: 'and', filters: [{ id: 'explicit.stat_2267564181', value: { max: -3 } }] }])
  })

  it('finds mods whose wording depends on the value', () => {
    const search = model(itemText('Crossbows', 'Loads 2 additional bolts', 'Lose 5 Life per enemy killed', 'Always Poison on Hit', 'Loads an additional bolt'))
    expect(search.unmatched).toEqual([])
    expect(search.filters.filter(filter => filter.group === 'mod').map(filter => [filter.ids, filter.value, filter.upperBound])).toEqual([
      [['explicit.stat_1967051901'], 2, false],
      [['explicit.stat_3695891184'], -5, true],
      [['explicit.stat_795138349'], 100, false],
      [['explicit.stat_1967051901'], undefined, false]
    ])
  })

  it('prefers the separate stats GGG has for some item classes', () => {
    const ids = (itemClass: string, mod: string) => model(itemText(itemClass, mod)).filters.filter(filter => filter.group === 'mod').flatMap(filter => filter.ids)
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
    expect(relic.filters.filter(filter => filter.ids[0]?.startsWith('sanctum.'))).not.toHaveLength(0)
    expect(relic.filters.some(filter => filter.ids.some(id => id.startsWith('explicit.')))).toBe(false)
  })

  it('knows when a search is not possible', () => {
    const magic = model(['Item Class: Belts', 'Rarity: Magic', 'Prime Heavy Belt', '--------', 'Item Level: 82'].join('\n'))
    expect([canSearch(magic, 'base'), canSearch(magic, 'category')]).toEqual([false, true])
    const unknown = model(['Item Class: Stackable Currency', 'Rarity: Currency', 'Divine Orb', '--------', 'Stack Size: 3/10'].join('\n'))
    expect([canSearch(unknown, 'base'), canSearch(unknown, 'category')]).toEqual([true, false])
  })

  it('counts combined resistances and keeps small values searchable', () => {
    expect(totalsOf('#% to all Elemental Resistances')).toEqual({ elementalResistance: 3 })
    expect(totalsOf('#% to Fire and Chaos Resistances')).toEqual({ elementalResistance: 1, chaosResistance: 1 })
    expect(totalsOf('# to Strength and Dexterity')).toEqual({ strength: 1, dexterity: 1 })
    expect(totalsOf('Minions have #% to all Elemental Resistances')).toEqual({})
    const amulet = model(itemText('Amulets', '+1 to Level of all Cold Skills'))
    expect(filterLimit(amulet.filters[0]!, 80)).toBe(1)
  })

  it('builds the link in the format of the server', async () => {
    const link = await buildTradeLink('Conquerors of Wraeclast', { type: 'Heavy Belt' })
    expect(link).toMatch(/^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Conquerors%20of%20Wraeclast\/[\w-]+$/)
    expect(JSON.parse(gunzipSync(Buffer.from(link.split('/').at(-1)!, 'base64url')).toString('utf8'))).toEqual({ type: 'Heavy Belt' })
  })
})
