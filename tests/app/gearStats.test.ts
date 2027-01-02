import { describe, expect, it } from 'vitest'
import { findGearStats, findInGear, gearPreview, gearQueryWords, markFound } from '~/utils/gearSearch'
import type { GearPlace, WeaponSet } from '~/utils/gearSlots'
import {
  buildGearStats,
  compareGearStats,
  countedGear,
  gearNeeds,
  gearStatBlocks,
  gearStatOf,
  hasHandsConflict,
  readGearSet,
  reportGearNeeds,
  unmetNeeds,
  usedWeaponSets,
  type GearStat,
  type GearStatLabel,
  type GearStats
} from '~/utils/gearStats'
import { createGearEntry, createGearSet, createGearWish, putEntry, type GearSet } from '~/utils/gearStore'
import { gearWishSearch } from '~/utils/gearWish'
import { emptyEditor, labelRow, statRow, withRowLimits, type EditorRowGroup, type EditorRowLabel, type ItemEditorRow, type ItemEditorState } from '~/utils/itemEditor'
import type { ItemModKind } from '~/utils/itemText'
import de from '~~/i18n/locales/de.json'
import { FULL_GEAR as FULL, gearOf as gear, STAT_LIST as list } from './gearSets'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const wishItem = (set: GearSet, place: GearPlace, text: string) => putEntry(set, place, createGearEntry(text), 'wish')
const wishSearch = (set: GearSet, place: GearPlace, state: Partial<ItemEditorState>) => putEntry(set, place, createGearWish(gearWishSearch({ ...emptyEditor(), ...state, rows: (state.rows ?? []).map((row, at) => row.group === 'mod' ? { ...row, key: `mod.${at}` } : row) })))
const limit = (group: EditorRowGroup, label: EditorRowLabel, min?: number, max?: number) => withRowLimits(labelRow(group, label), min, max, 100)
function mod(text: string, min?: number, max?: number, kind?: ItemModKind): ItemEditorRow {
  const stat = list.stats.find(entry => entry.text === text)
  if (!stat) throw new Error(text)
  return withRowLimits(statRow(stat, [], kind), min, max, 100)
}

const sums = (set: GearSet, weaponSet: WeaponSet = 1, withWishes = false) => buildGearStats(countedGear(readGearSet(set, list), weaponSet, withWishes))
const valueOf = (stats: GearStats, label: GearStatLabel) => gearStatOf(stats, label)?.values?.[0]
const valuesOf = (stats: GearStats, ...labels: GearStatLabel[]) => Object.fromEntries(labels.map(label => [label, valueOf(stats, label)]))
const partsOf = (stat?: GearStat) => stat?.parts.map(({ source, values }) => `${source.place} ${values.join('-')}`)
const textStat = (stats: GearStats, text: string, group = 'gear') => stats.stats.find(stat => stat.statText === text && stat.group === group)

describe('sums of the gear', () => {
  const stats = sums(FULL)

  it('adds up a whole character, checked by hand', () => {
    expect(valuesOf(stats, 'life', 'mana', 'ar', 'ev', 'spirit', 'movementSpeed')).toEqual({
      // Chest, helmet with its rune, boots, belt, both rings (the second one 100 + 20 % quality).
      life: 250 + 87 + 75 + 150 + 92 + 123 + 120,
      mana: 115 + 105,
      ar: 1453 + 415,
      ev: 179 + 416,
      spirit: 20 + 46,
      movementSpeed: 35
    })
    expect(valuesOf(stats, 'fireResistance', 'coldResistance', 'lightningResistance', 'elementalResistance', 'chaosResistance')).toEqual({
      fireResistance: 34 + 9 + (8 + 19) + (22 + 11),
      coldResistance: 39 + 44 + (8 + 19) + 11,
      // With the runes of chest (36) and gloves (18).
      lightningResistance: 36 + (27 + 18) + 6 + 14 + (8 + 19) + 11,
      elementalResistance: 103 + 121 + 139,
      chaosResistance: 5 + 4 + 14
    })
    expect(valuesOf(stats, 'strength', 'dexterity', 'intelligence')).toEqual({ strength: 32 + 14, dexterity: 14, intelligence: 12 + 27 + 14 })
    expect(stats.gaps).toEqual([])
  })

  it('names what every item contributes', () => {
    expect(partsOf(gearStatOf(stats, 'strength'))).toEqual(['helmet 14', 'body 32'])
    expect(gearStatOf(stats, 'strength')!.parts.map(part => part.text)).toEqual(['+14 to all Attributes', '+32 to Strength'])
    expect(partsOf(gearStatOf(stats, 'elementalResistance'))!.filter(part => part.startsWith('ring'))).toEqual(['ring1 24', 'ring1 57', 'ring2 22', 'ring2 33'])
    // Both mods of the ring are one item.
    expect([...new Set(gearStatOf(stats, 'fireResistance')!.parts.map(({ source }) => source.place))]).toEqual(['body', 'boots', 'ring1', 'ring2'])
    for (const stat of stats.stats.filter(({ label, values }) => label && values)) {
      expect(stat.values![0], stat.key).toBeCloseTo(stat.parts.reduce((sum, part) => sum + part.values[0]!, 0))
    }
  })

  it('takes the values quality strengthens, rounded down like the game', () => {
    const ring = sums(gear({ ring1: GEAR_ITEMS.qualityRing }))
    expect(valuesOf(ring, 'fireResistance', 'elementalResistance')).toEqual({ fireResistance: 8 + 19, elementalResistance: 81 })
  })

  it('leaves out mods that are part of the own values of an item', () => {
    for (const text of ['# to Armour', '#% increased Armour', '#% increased Evasion Rating', '#% increased Physical Damage', 'Adds # to # Fire Damage', '#% increased Critical Hit Chance']) {
      expect(textStat(stats, text), text).toBeUndefined()
    }
    expect(valuesOf(stats, 'pdps', 'edps', 'crit', 'aps')).toEqual({ pdps: (370 + 792) / 2, edps: (32 + 50) / 2, crit: 10.72, aps: 1 })
    // The text names the requirements that are left.
    expect(textStat(sums(gear({ off1: GEAR_ITEMS.rareTarge })), '#% increased Attribute Requirements')).toBeUndefined()
  })

  it('adds flat values of jewellery to those of the armour', () => {
    const both = gearStatOf(sums(gear({ amulet: GEAR_ITEMS.spiritAmulet, off1: GEAR_ITEMS.manaFocus })), 'es')
    expect([both?.values, partsOf(both)]).toEqual([[85], ['off1 54', 'amulet 31']])
  })

  it('adds both numbers of a damage range on their own', () => {
    const added = textStat(sums(gear({ ring1: EXAMPLE_ITEMS.ring, off1: GEAR_ITEMS.magicQuiver })), 'Adds # to # Physical Damage to Attacks')
    expect([added?.values, added?.text]).toEqual([[7 + 14, 14 + 18], 'Adds 21 to 32 Physical Damage to Attacks'])
  })

  it('adds the same mod of several items', () => {
    const quiver = textStat(sums(gear({ off1: GEAR_ITEMS.rareQuiver })), '#% increased Attack Speed')
    expect([quiver?.values, quiver?.text]).toEqual([[19], '19% increased Attack Speed'])
    const jewels = textStat(sums(gear({ jewels: [GEAR_ITEMS.rareJewel, GEAR_ITEMS.rareJewel] })), '#% increased Critical Damage Bonus')
    expect([jewels?.values, jewels?.parts.length]).toEqual([[24], 2])
  })

  it('keeps flasks and charms apart and never adds them up', () => {
    const flasks = stats.stats.filter(({ group }) => group === 'flask')
    expect(new Set(flasks.flatMap(({ parts }) => parts.map(({ source }) => source.place)))).toEqual(new Set(['lifeFlask', 'manaFlask', 'charm1']))
    expect(stats.stats.filter(({ group }) => group === 'gear').flatMap(({ parts }) => parts).some(({ source }) => /Flask|charm/.test(source.place))).toBe(false)
    expect(partsOf(textStat(stats, 'Consumes # of # Charges on use', 'flask'))).toEqual(['lifeFlask 8-75', 'manaFlask 10-30', 'charm1 40-40'])
    expect(textStat(stats, 'Consumes # of # Charges on use', 'flask')?.values).toBeNull()
  })

  it('does not count what depends on something, multiplies or belongs to one item', () => {
    const belts = (lines: string) => `Item Class: Belts\nRarity: Rare\nGrim Coil\nHeavy Belt\n--------\nItem Level: 80\n--------\n${lines}`
    const more = '{ Unique Modifier }\n31% more maximum Physical Attack Damage\n{ Unique Modifier }\n+20 to maximum Life per Socket filled\n{ Prefix Modifier "x" }\n+50 to maximum Life'
    const apart = sums(gear({ belt: belts(more), jewels: [belts(more).replace('Belts', 'Jewels')] }))
    expect(valueOf(apart, 'life')).toBe(100)
    for (const [text, scope] of [['# to maximum Life per Socket filled', 'condition'], ['#% more maximum Physical Attack Damage', 'multiplier']] as const) {
      const stat = textStat(apart, text)
      expect([stat?.scope, stat?.values, stat?.parts.length], text).toEqual([scope, null, 2])
    }
    // Effects that can be added up although they name an occasion.
    expect(textStat(sums(gear({ ring1: EXAMPLE_ITEMS.ring, main1: GEAR_ITEMS.talisman })), 'Gain # Life per enemy killed')?.values).toEqual([107])
  })

  it('names lines, entries and items it cannot read', () => {
    const broken = gear({ helmet: EXAMPLE_ITEMS.helmet.replace('+20(20-30) to Spirit', '+20 to Something New'), ring1: 'nothing', boots: `${EXAMPLE_ITEMS.boots.split('{')[0]}Unidentified` })
    expect(sums(broken).gaps.map(gap => [gap.kind, gap.source.place, gap.kind === 'lines' ? gap.lines : undefined])).toEqual([
      ['lines', 'helmet', ['+20 to Something New']],
      ['unidentified', 'boots', undefined],
      ['unreadable', 'ring1', undefined]
    ])
  })
})

describe('blocks of the values', () => {
  it('has every named value of the gear once, and nothing else', () => {
    const total = sums(FULL)
    const blocks = gearStatBlocks(total)
    expect(blocks.map(({ block }) => block)).toEqual(['defence', 'damage', 'resistance', 'other'])
    const keys = blocks.flatMap(({ stats }) => stats.map(({ key }) => key))
    expect(keys.toSorted()).toEqual(total.stats.filter(({ group, label }) => group === 'gear' && label).map(({ key }) => key).toSorted())
    expect(blocks[2]!.stats.map(({ label }) => label)).toEqual(['fireResistance', 'coldResistance', 'lightningResistance', 'elementalResistance', 'chaosResistance'])
  })

  it('leaves out empty blocks', () => {
    expect(gearStatBlocks(sums(gear({ belt: GEAR_ITEMS.normalBelt })))).toEqual([])
    expect(gearStatBlocks({ stats: [], gaps: [] })).toEqual([])
  })
})

describe('weapon sets', () => {
  it('counts the weapons of one set only', () => {
    expect(valueOf(sums(FULL, 2), 'dexterity')).toBe(14 + 15 + 12)
    expect(valueOf(sums(FULL, 3), 'es')).toBe(62)
    expect(usedWeaponSets(readGearSet(FULL, list))).toEqual([1, 2, 3])
    expect(usedWeaponSets(readGearSet(gear({ off2: GEAR_ITEMS.crestShield, helmet: EXAMPLE_ITEMS.helmet }), list))).toEqual([2])
  })

  it('lists two weapons next to each other instead of adding them', () => {
    const speed = gearStatOf(sums(FULL, 2), 'aps')
    expect([speed?.values, partsOf(speed)]).toEqual([null, ['main2 1.59', 'off2 1.65']])
  })

  it('shows only what differs', () => {
    const set = gear({ helmet: EXAMPLE_ITEMS.helmet, ring1: EXAMPLE_ITEMS.ring, off1: GEAR_ITEMS.socketedBuckler, off2: GEAR_ITEMS.crestShield })
    const rows = compareGearStats([sums(set, 1), sums(set, 2)])
    expect(Object.fromEntries(rows.filter(({ stat }) => stat.label).map(({ stat, columns }) => [stat.key, columns.map(column => column?.values?.[0])]))).toEqual({
      life: [75 + 87 + 120, 75 + 87 + 120 + 18],
      ar: [undefined, 104],
      ev: [179 + 149, 179],
      es: [undefined, 33],
      block: [23, 25],
      fireResistance: [22 + 11, 22 + 11 + 28],
      coldResistance: [11 + 29, 11],
      lightningResistance: [11 + 24, 11],
      elementalResistance: [22 + 33 + 53, 22 + 33 + 28]
    })
    expect(rows.some(({ stat }) => stat.label === 'chaosResistance')).toBe(false)
    expect(compareGearStats([sums(set, 1), sums(set, 1)])).toEqual([])
  })
})

describe('sums with wishes', () => {
  const wanted = (rows: ItemEditorRow[], changes: Partial<ItemEditorState> = {}) => wishSearch(gear({ ring1: GEAR_ITEMS.qualityRing, ring2: EXAMPLE_ITEMS.ring }), 'ring1', { category: 'accessory.ring', rows, ...changes })

  it('puts the wish in the place of the item only when asked to', () => {
    const set = wishItem(gear({ ring1: GEAR_ITEMS.qualityRing }), 'ring1', EXAMPLE_ITEMS.ring)
    expect(valueOf(sums(set), 'life')).toBe(123)
    const wished = gearStatOf(sums(set, 1, true), 'life')
    // A wished item has exact values.
    expect([wished?.values, wished?.limit, wished?.parts[0]!.source.isWish]).toEqual([[120], undefined, true])
  })

  it('marks the values of a search as the least', () => {
    const life = gearStatOf(sums(wanted([limit('total', 'life', 90)]), 1, true), 'life')
    expect([life?.values, life?.limit, life?.parts.map(part => part.limit)]).toEqual([[210], 'min', ['min', undefined]])
    const loose = gearStatOf(sums(wanted([limit('total', 'life', 90)], { looseness: 50 }), 1, true), 'life')
    expect(loose?.values).toEqual([45 + 120])
  })

  it('does not spread a total over the elements', () => {
    const stats = sums(wanted([limit('total', 'elementalResistance', 80)]), 1, true)
    expect(valuesOf(stats, 'fireResistance', 'elementalResistance')).toEqual({ fireResistance: 33, elementalResistance: 80 + 55 })
    expect(stats.gaps.map(({ kind }) => kind)).toEqual(['sumOnly'])
  })

  it('counts named elements for the total, too', () => {
    const stats = sums(wanted([limit('total', 'fireResistance', 40), mod('#% to Cold Resistance', 20)]), 1, true)
    expect(valuesOf(stats, 'fireResistance', 'coldResistance', 'elementalResistance')).toEqual({ fireResistance: 73, coldResistance: 31, elementalResistance: 60 + 55 })
    expect(stats.gaps).toEqual([])
    // The same mod as explicit and as a total is not two mods.
    expect(valueOf(sums(wanted([limit('total', 'fireResistance', 40), mod('#% to Fire Resistance', 30)]), 1, true), 'fireResistance')).toBe(73)
  })

  it('keeps the mean of a damage range away from its two numbers', () => {
    const stats = sums(wanted([mod('Adds # to # Physical Damage to Attacks', 15)]), 1, true).stats.filter(({ statText }) => statText === 'Adds # to # Physical Damage to Attacks')
    expect(stats.map(({ values, limit: side }) => [values, side]).sort()).toEqual([[[15], 'min'], [[7, 14], undefined]])
  })

  it('counts nothing when only some of the conditions are needed, and says so', () => {
    const stats = sums(wanted([limit('total', 'life', 90), limit('total', 'mana', 50)], { minMatches: 1 }), 1, true)
    expect(valueOf(stats, 'life')).toBe(120)
    expect(stats.gaps).toMatchObject([{ kind: 'someOf', count: 1 }])
  })

  it('never adds an upper limit', () => {
    const stat = gearStatOf(sums(wanted([limit('total', 'life', undefined, 50)]), 1, true), 'life')
    expect([stat?.values, partsOf(stat)]).toEqual([null, ['ring1 50', 'ring2 120']])
  })

  it('adds a wished jewel only with wishes', () => {
    const set = wishSearch(gear({ jewels: [GEAR_ITEMS.rareJewel] }), 'jewels', { category: 'jewel', rows: [mod('#% increased Critical Damage Bonus', 10)] })
    expect(textStat(sums(set), '#% increased Critical Damage Bonus')?.values).toEqual([12])
    const wished = textStat(sums(set, 1, true), '#% increased Critical Damage Bonus')
    expect([wished?.values, wished?.limit, wished?.text]).toEqual([[22], 'min', '22% increased Critical Damage Bonus'])
  })

  it('adds a wished jewel that is an item with its exact values, and never to what is worn', () => {
    const set = putEntry(gear({ jewels: [GEAR_ITEMS.rareJewel] }), 'jewels', createGearEntry(GEAR_ITEMS.rareJewel), 'wish')
    expect(textStat(sums(set), '#% increased Critical Damage Bonus')?.values).toEqual([12])
    const wished = textStat(sums(set, 1, true), '#% increased Critical Damage Bonus')
    expect([wished?.values, wished?.limit]).toEqual([[24], undefined])
  })

  it('tells when a wished two-handed weapon would need the other hand', () => {
    const set = wishItem(gear({ main1: TWIN_SWORDS.first, off1: GEAR_ITEMS.crestShield }), 'main1', EXAMPLE_ITEMS.sword)
    const all = readGearSet(set, list)
    expect([hasHandsConflict(countedGear(all, 1), 1), hasHandsConflict(countedGear(all, 1, true), 1)]).toEqual([false, true])
  })
})

describe('requirements', () => {
  it('names the highest of each and the item behind it', () => {
    const needs = (weaponSet: WeaponSet) => gearNeeds(countedGear(readGearSet(FULL, list), weaponSet)).map(({ requirement, value, sources }) => [requirement, value, sources.map(({ place }) => place)])
    expect(needs(1)).toEqual([['level', 75, ['boots']], ['strength', 121, ['body']], ['dexterity', 101, ['boots']]])
    expect(needs(3)).toEqual([['level', 77, ['main3']], ['strength', 121, ['body']], ['dexterity', 101, ['boots']], ['intelligence', 91, ['off3']]])
  })

  it('only tells what the text says was not met', () => {
    expect(unmetNeeds(readGearSet(FULL, list)).map(({ requirement, value, sources }) => [requirement, value, sources[0]!.place])).toEqual([['intelligence', 91, 'off3']])
  })

  it('names what only the other weapon sets need more', () => {
    const sources = readGearSet(FULL, list)
    const sets = ([1, 3] as const).map(set => ({ set, gear: countedGear(sources, set) }))
    const report = (weaponSet: WeaponSet) => reportGearNeeds(countedGear(sources, weaponSet), weaponSet, sets)
    expect(report(1).needs).toEqual(gearNeeds(countedGear(sources, 1)))
    expect(report(1).others.map(({ set, need }) => [set, need.requirement, need.value])).toEqual([[3, 'level', 77], [3, 'intelligence', 91]])
    expect(report(3).others).toEqual([])
    // Also from a set that is not open, but only once.
    expect(report(1).unmet).toHaveLength(1)
  })
})

describe('search in the gear', () => {
  const nameOf = (label: EditorRowLabel) => de.itemEditor.filters[label]
  const all = readGearSet(FULL, list)
  const find = (query: string, sources = all) => findInGear(sources, gearQueryWords(query)!, nameOf).map(({ source, lines }) => [source.place, lines])
  const found = (query: string) => findGearStats(sums(FULL).stats, gearQueryWords(query)!, nameOf)

  it('finds a resistance also in "all Elemental Resistances", in English and in German', () => {
    const fire = [
      ['body', ['+34% to Fire Resistance']],
      ['boots', ['+9% to Fire Resistance']],
      ['ring1', ['+8% to all Elemental Resistances', '+19% to all Elemental Resistances']],
      ['ring2', ['+22% to Fire Resistance', '+11% to all Elemental Resistances']]
    ]
    expect(find('fire res')).toEqual(fire)
    expect(find('  FEUERRES ')).toEqual(fire)
    expect(found('fire res').map(stat => [stat.key, stat.values, new Set(stat.parts.map(({ source }) => source.id)).size])).toEqual([['fireResistance', [103], 4]])
  })

  it('looks at own values, runes and names, but not at requirements', () => {
    expect(find('ausweichen').map(([place]) => place)).toEqual(['helmet', 'boots'])
    expect(find('greentusk')).toEqual([['main2', []], ['off2', []]])
    // "Requires" and "Crest" contain it, too.
    expect(find('res', readGearSet(gear({ off1: GEAR_ITEMS.normalBelt, belt: GEAR_ITEMS.magicTarge }), list))).toEqual([])
    expect(gearQueryWords(' f ')).toBeNull()
  })

  it('does not find an element in a wish that only names the total', () => {
    const wish = readGearSet(wishSearch(createGearSet(), 'ring1', { category: 'accessory.ring', rows: [limit('total', 'elementalResistance', 80)] }), list)
    expect(find('fire', wish)).toEqual([])
    expect(find('elementar', wish)).toEqual([['ring1', ['+80% total to Elemental Resistances']]])
  })

  it('marks the lines of the card', () => {
    const ring = all.find(({ place }) => place === 'ring2')!
    const card = markFound(gearPreview(ring)!, gearQueryWords('life')!, nameOf)
    expect(card.mods.flat().filter(line => line.found).map(line => line.text)).toEqual(['+120 to maximum Life', 'Gain 37 Life per enemy killed'])
    expect(card.titleFound).toBe(false)
  })
})
