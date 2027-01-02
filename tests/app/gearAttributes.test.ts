import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import { buildRequirements, matchGame, missingToPutOn, requirementRow, unusableInSets, type GameReadings } from '~/utils/gearAttributes'
import type { GearCharacter } from '~/utils/gearCharacter'
import type { WeaponSet } from '~/utils/gearSlots'
import { buildGearStats, countedGear, readGearSet } from '~/utils/gearStats'
import { createGearEntry, createGearSet, createGearWish, putEntry, wearEntry, type GearSet } from '~/utils/gearStore'
import { gearWishSearch } from '~/utils/gearWish'
import { emptyEditor, labelRow, withRowLimits } from '~/utils/itemEditor'
import { buildResistances } from '~/utils/resistances'
import { gearOf, STAT_LIST } from './gearSets'

/** An item that needs something; `needs` as in the game, e.g. `Level 60, 100 Str`. */
const item = (itemClass: string, needs: string, ...lines: string[]) =>
  `Item Class: ${itemClass}\nRarity: Unique\nTest Piece\nTest Base\n--------\n${needs ? `Requires: ${needs}\n--------\n` : ''}Item Level: 80\n--------\n${lines.length ? lines.join('\n') : '+1 to Spirit'}`

const counted = (set: GearSet, weaponSet: WeaponSet = 1, withWishes = false) => countedGear(readGearSet(set, STAT_LIST), weaponSet, withWishes)
const report = (set: GearSet, character?: GearCharacter, weaponSet: WeaponSet = 1) => buildRequirements(counted(set, weaponSet), character)
const strength = (set: GearSet, character?: GearCharacter, weaponSet: WeaponSet = 1) => requirementRow(report(set, character, weaponSet), 'strength')
const places = (set: GearSet, character?: GearCharacter) => report(set, character).unusable.map(({ source }) => source.place)
const match = (set: GearSet, readings: GameReadings, character?: GearCharacter) => matchGame(counted(set), character, readings)
const withStrength = (rest: number): GearCharacter => ({ attributes: { strength: rest } })

/** Gives 20 + 5 strength and needs 100. */
const GEAR = gearOf({
  helmet: item('Helmets', 'Level 60, 100 Str'),
  ring1: item('Rings', '', '+20 to Strength'),
  amulet: item('Amulets', 'Level 40', '+5 to all Attributes')
})

describe('level and attributes of a character', () => {
  it('say nothing while nobody has told them', () => {
    expect(report(GEAR)).toMatchObject({
      unusable: [],
      notes: [],
      rows: [
        { requirement: 'level', need: 60, state: 'unknown', missing: 0 },
        { requirement: 'strength', gear: 25, need: 100, state: 'unknown', missing: 0 },
        { requirement: 'dexterity', gear: 5, state: 'met', missing: 0 },
        { requirement: 'intelligence', gear: 5, state: 'met', missing: 0 }
      ]
    })
    expect(report(GEAR).rows.every(row => row.have === undefined)).toBe(true)
  })

  it('are gear, tattoo and rest', () => {
    // 20 + 5 + 5 + 80 = 110.
    const character: GearCharacter = { level: 59, trials: { fireTrial: 'attribute', coldTrial: 'resistance' }, attributes: { strength: 80, intelligence: 0 } }
    const { rows, unusable } = report(GEAR, character)
    expect(rows).toMatchObject([
      { have: 59, need: 60, state: 'missed', missing: 1 },
      { have: 110, gear: 25, bonus: 5, rest: 80, need: 100, state: 'met', missing: 0 },
      { gear: 5, state: 'met' },
      { have: 5, gear: 5, bonus: 0, rest: 0, state: 'met' }
    ])
    expect(unusable.map(({ source }) => source.place)).toEqual(['helmet'])
  })

  it('count for every weapon set on their own', () => {
    const set = gearOf({ main1: item('Two Hand Maces', '90 Str'), main2: item('One Hand Maces', '110 Str', '+15 to Strength'), off2: item('Shields', '50 Str') }, GEAR)
    // 25 + 70, and 15 more with the second set.
    expect(strength(set, withStrength(70))).toMatchObject({ have: 90 + 5, need: 100, state: 'missed', missing: 5 })
    expect(strength(set, withStrength(70), 2)).toMatchObject({ have: 110, need: 110, state: 'met', missing: 0 })
    expect(strength(set, withStrength(69), 2)).toMatchObject({ have: 94, need: 110, state: 'missed', missing: 16 })
  })
})

describe('items that cannot be used', () => {
  it('give nothing, so others can fall with them', () => {
    const set = gearOf({
      belt: item('Belts', '100 Str', '+30 to Dexterity'),
      gloves: item('Gloves', '60 Dex', '+20 to Intelligence'),
      boots: item('Boots', '40 Int'),
      ring1: item('Rings', '', '+10 to Strength')
    })
    const rest = { dexterity: 30, intelligence: 20 }
    expect(places(set, { attributes: { strength: 90, ...rest } })).toEqual([])
    expect(places(set, { attributes: { strength: 89, ...rest } })).toEqual(['gloves', 'boots', 'belt'])
    expect(report(set, { attributes: { strength: 89, ...rest } }).rows.map(({ have, missing }) => [have, missing])).toEqual([[undefined, 0], [99, 1], [30, 30], [20, 20]])
  })

  it('carry themselves while they are worn', () => {
    const set = gearOf({ helmet: item('Helmets', '100 Str', '+15 to Strength') })
    expect(strength(set, withStrength(85))).toMatchObject({ have: 100, state: 'met' })
    // Without it there are 84 left, and that is what it takes to wear it again.
    expect(strength(set, withStrength(84))).toMatchObject({ have: 84, state: 'missed', missing: 16 })
  })

  it('come back when what took the attributes away is out, too', () => {
    const set = gearOf({ helmet: item('Helmets', '100 Str'), ring1: item('Rings', 'Level 90', '-20 to Strength') })
    expect(places(set, { level: 90, attributes: { strength: 110 } })).toEqual(['helmet'])
    expect(places(set, { level: 80, attributes: { strength: 110 } })).toEqual(['ring1'])
  })

  it('carry each other', () => {
    const set = gearOf({ helmet: item('Helmets', '100 Str', '+20 to Dexterity'), gloves: item('Gloves', '100 Dex', '+20 to Strength') })
    expect(places(set, { attributes: { strength: 80, dexterity: 80 } })).toEqual([])
    expect(places(set, { attributes: { strength: 79, dexterity: 80 } })).toEqual(['helmet', 'gloves'])
  })
})

describe('why an item cannot be used', () => {
  const reasons = (set: GearSet, character: GearCharacter) => report(set, character).unusable.map(({ source, shortages, causes }) => ({
    place: source.place, shortages: shortages.map(({ requirement, value, have }) => [requirement, value, have]), causes: causes.map(({ place }) => place)
  }))

  it('names what is missing, and the item it depends on', () => {
    const set = gearOf({
      belt: item('Belts', '100 Str', '+30 to Dexterity'),
      gloves: item('Gloves', 'Level 50, 60 Dex', '+20 to Intelligence'),
      boots: item('Boots', '40 Int'),
      ring1: item('Rings', '', '+10 to Strength')
    })
    // 89 + 10 strength. Without the belt there are 30 dexterity, without the gloves 20 intelligence.
    expect(reasons(set, { level: 60, attributes: { strength: 89, dexterity: 30, intelligence: 20 } })).toEqual([
      { place: 'gloves', shortages: [['dexterity', 60, 30]], causes: ['belt'] },
      { place: 'boots', shortages: [['intelligence', 40, 20]], causes: ['gloves'] },
      { place: 'belt', shortages: [['strength', 100, 99]], causes: [] }
    ])
    // The level is missing whatever the belt gives.
    expect(reasons(set, { level: 40, attributes: { strength: 89, dexterity: 30, intelligence: 20 } })[0]).toEqual(
      { place: 'gloves', shortages: [['level', 50, 40], ['dexterity', 60, 30]], causes: ['belt'] }
    )
  })

  it('tells which of two that carry each other is the first', () => {
    const set = gearOf({ helmet: item('Helmets', '100 Str', '+20 to Dexterity'), gloves: item('Gloves', '100 Dex', '+20 to Strength') })
    expect(reasons(set, { attributes: { strength: 79, dexterity: 80 } })).toEqual([
      { place: 'helmet', shortages: [['strength', 100, 79]], causes: [] },
      { place: 'gloves', shortages: [['dexterity', 100, 80]], causes: ['helmet'] }
    ])
  })

  it('counts what the item itself takes away', () => {
    expect(reasons(gearOf({ helmet: item('Helmets', '100 Str', '-20 to Strength') }), withStrength(110))).toMatchObject([{ shortages: [['strength', 100, 90]] }])
  })

  it('looks at the other weapon sets for what is fine with the open one', () => {
    const set = gearOf({ main1: item('One Hand Maces', '', '+20 to Strength'), main2: item('One Hand Maces', '200 Str'), helmet: item('Helmets', '100 Str'), gloves: item('Gloves', '150 Str') })
    const inSets = (first: WeaponSet, second: WeaponSet) => unusableInSets([first, second].map(weaponSet => ({ set: weaponSet, report: report(set, withStrength(80), weaponSet) })))
      .map(({ source, set, onlyWith }) => [source.place, set, onlyWith])
    expect(inSets(1, 2)).toEqual([['gloves', 1, undefined], ['main2', 2, undefined], ['helmet', 2, 2]])
    expect(inSets(2, 1).map(([place]) => place).sort()).toEqual(['gloves', 'helmet', 'main2'])
  })
})

describe('putting an item on again', () => {
  const again = (set: GearSet, place: string, character: GearCharacter) => {
    const worn = counted(set)
    return missingToPutOn(worn, worn.find(source => source.place === place)!, character).map(({ requirement, value, have }) => [requirement, value, have])
  }

  it('takes as much as it needs without its own attributes', () => {
    const set = gearOf({ helmet: item('Helmets', 'Level 60, 100 Str', '+15 to Strength') })
    expect(again(set, 'helmet', { level: 60, attributes: { strength: 85 } })).toEqual([['strength', 100, 85]])
    expect(again(set, 'helmet', { level: 60, attributes: { strength: 100 } })).toEqual([])
    // It cannot be used anyway, or nobody knows.
    expect(again(set, 'helmet', { level: 60, attributes: { strength: 84 } })).toEqual([])
    expect(again(set, 'helmet', {})).toEqual([])
  })

  it('counts what falls without it', () => {
    const set = gearOf({ helmet: item('Helmets', '100 Str', '+20 to Dexterity'), gloves: item('Gloves', '100 Dex', '+20 to Strength') })
    expect(again(set, 'helmet', { attributes: { strength: 80, dexterity: 80 } })).toEqual([['strength', 100, 80]])
  })
})

describe('what stays open', () => {
  const helmet = item('Helmets', 'Level 60, 100 Str, 100 Dex, 100 Int')
  const LOW: GearCharacter = { level: 60, attributes: { strength: 10, dexterity: 10, intelligence: 10 } }
  const states = (set: GearSet, character = LOW) => report(set, character).rows.map(({ state }) => state)
  const ring = (line: string) => gearOf({ helmet, ring1: item('Rings', '', line) })

  it('is certain without such a line', () => {
    expect(states(ring('+1 to Spirit'))).toEqual(['met', 'missed', 'missed', 'missed'])
  })

  it.each([
    ['10% increased Strength', ['unclear', 'missed', 'missed']],
    ['10% reduced Dexterity', ['missed', 'unclear', 'missed']],
    ['10% increased Attributes', ['unclear', 'unclear', 'unclear']],
    ['+1 to all Attributes per Level', ['unclear', 'unclear', 'unclear']],
    ['Equipment has no Attribute Requirements', ['unclear', 'unclear', 'unclear']],
    ['Equipment and Skill Gems have 20% increased Attribute Requirements', ['unclear', 'unclear', 'unclear']],
    ['Equipment and Skill Gems have 20% reduced Attribute Requirements', ['unclear', 'unclear', 'unclear']]
  ])('with "%s"', (line, expected) => {
    const set = ring(line)
    // An item with anything that is missed for certain is out, the others are not.
    expect(buildRequirements(counted(gearOf({ helmet: item('Helmets', '100 Str'), gloves: item('Gloves', '100 Dex'), boots: item('Boots', '100 Int') }, set)), LOW).rows.slice(1).map(({ state }) => state)).toEqual(expected)
    expect(report(set, LOW).notes).toHaveLength(1)
  })

  it('with lines about weapons only for them', () => {
    const weapons = { main1: item('One Hand Maces', '100 Str'), off1: item('Shields', '100 Dex') }
    const wearing = (line: string) => report(gearOf({ ...weapons, ring1: item('Rings', '', line) }), LOW)
    const unusable = (line: string) => wearing(line).unusable.map(({ source }) => source.place)
    expect(unusable('+1 to Spirit')).toEqual(['main1', 'off1'])
    expect(unusable('Ignore Strength Requirements of main hand Weapon')).toEqual(['off1'])
    expect(unusable('Strength can satisfy other Attribute Requirements of Melee Weapons and Melee Skills')).toEqual(['main1'])
    expect(places(gearOf({ helmet: item('Helmets', '100 Str'), ring1: item('Rings', '', 'Ignore Strength Requirements of main hand Weapon') }), LOW)).toEqual(['helmet'])
  })

  it('with two weapons that both need two hands', () => {
    const set = gearOf({ main1: item('Two Hand Maces', 'Level 50, 100 Str'), helmet: item('Helmets', '90 Str') })
    const both = putEntry(set, 'off1', createGearEntry(item('Two Hand Maces', '100 Str')))
    expect(places(set, LOW)).toEqual(['main1', 'helmet'])
    expect(places(both, LOW)).toEqual(['helmet'])
  })

  it('with an item nobody can read', () => {
    const unidentified = 'Item Class: Rings\nRarity: Rare\nGold Ring\n--------\nItem Level: 80\n--------\nUnidentified'
    expect(states(gearOf({ helmet, ring1: unidentified }))).toEqual(['met', 'unclear', 'unclear', 'unclear'])
    // More can only help.
    expect(states(gearOf({ helmet, ring1: unidentified }), { level: 60, attributes: { strength: 100, dexterity: 100, intelligence: 100 } })).toEqual(['met', 'met', 'met', 'met'])
  })

  it('with a wish, which only says how much there is at least', () => {
    const wish = createGearWish(gearWishSearch({ ...emptyEditor(), category: 'accessory.ring', rows: [withRowLimits(labelRow('total', 'strength'), 30, undefined, 100)] }))
    const set = putEntry(gearOf({ helmet: item('Helmets', '100 Str') }), 'ring1', wish)
    const row = (rest: number) => requirementRow(buildRequirements(counted(set, 1, true), withStrength(rest)), 'strength')
    expect(row(70)).toMatchObject({ have: 100, limit: 'min', state: 'met' })
    expect(row(69)).toMatchObject({ have: 99, limit: 'min', state: 'unclear', missing: 0 })
  })

  it('names every line about attributes GGG knows, and nothing that only counts by them', () => {
    const named: string[] = []
    for (const [statText, stats] of Object.entries(statFile.stats)) {
      const groups = stats.map(stat => stat.split(':')[1]).join('')
      if (!/strength|dexterity|intelligence|attribute/i.test(statText) || groups === 'l') continue
      const suffix = groups.includes('e') ? '' : groups.includes('i') ? ' (implicit)' : groups.includes('n') ? ' (enchant)' : groups.includes('r') ? ' (rune)' : ''
      const { notes, rows } = report(gearOf({ ring1: item('Rings', '', `${statText.replaceAll('#', '5')}${suffix}`) }))
      const isAdded = rows.some(({ gear }) => gear > 0)
      expect(isAdded && notes.length > 0, statText).toBe(false)
      if (notes.length) named.push(statText)
    }
    expect(named.sort()).toMatchInlineSnapshot(`
      [
        "# to all Attributes per Level",
        "# to all Attributes per Socket filled",
        "#% increased Attributes",
        "#% increased Attributes per Socket filled",
        "#% increased Dexterity",
        "#% increased Intelligence",
        "#% increased Strength",
        "Bonded: # to Dexterity",
        "Bonded: # to Strength",
        "Conquered Attribute Passive Skills also grant # to Dexterity",
        "Conquered Attribute Passive Skills also grant # to Intelligence",
        "Conquered Attribute Passive Skills also grant # to Strength",
        "Conquered Attribute Passive Skills also grant # to all Attributes",
        "Equipment and Skill Gems have #% increased Attribute Requirements",
        "Equipment has no Attribute Requirements",
        "Ignore Strength Requirements of main hand Weapon",
        "Notable Passive Skills in Radius also grant #% increased Dexterity",
        "Notable Passive Skills in Radius also grant #% increased Intelligence",
        "Notable Passive Skills in Radius also grant #% increased Strength",
        "Strength can satisfy other Attribute Requirements of Melee Weapons and Melee Skills",
      ]
    `)
  })
})

describe('matching with the character window', () => {
  const READINGS: GameReadings = { level: 92, attributes: { strength: 144, dexterity: 40, intelligence: 31 } }

  it('keeps what gear and tattoos do not explain and shows the values of the game', () => {
    const trials = { fireTrial: 'attribute' } as const
    const { character, unusable, low } = match(GEAR, READINGS, { trials })
    // 144 - 25 - 5, 40 - 5, 31 - 5.
    expect(character).toEqual({ trials, level: 92, attributes: { strength: 114, dexterity: 35, intelligence: 26 } })
    expect([unusable, low]).toEqual([[], []])
    expect(report(GEAR, character).rows.map(({ have }) => have)).toEqual([92, 144, 40, 31])
  })

  it('stays right after a swap', () => {
    const { character } = match(GEAR, READINGS)
    const after = wearEntry(GEAR, createGearEntry(item('Rings', '', '+3 to Strength', '+8 to Dexterity')), { place: 'ring1' })
    expect(report(after, character).rows.map(({ have }) => have)).toEqual([92, 144 - 20 + 3, 40 + 8, 31])
  })

  it('only changes what was typed in', () => {
    const { character } = match(GEAR, READINGS)
    expect(match(GEAR, { attributes: { dexterity: 50 } }, character).character).toEqual({ ...character, attributes: { ...character!.attributes, dexterity: 45 } })
    expect(match(GEAR, { resistances: { fire: { total: 30 } } }, character).character).toEqual({ ...character, rest: { fire: 30 + 60 - 10 } })
  })

  it('leaves out what the game does not count, also for the resistances', () => {
    const set = gearOf({ body: item('Body Armours', '150 Str', '+10 to Strength', '+30% to Fire Resistance'), belt: item('Belts', '', '+12% to Fire Resistance') }, GEAR)
    const { character, unusable, carried } = match(set, { attributes: { strength: 120 }, resistances: { fire: { total: 20 } } })
    expect(unusable.map(({ place }) => place)).toEqual(['body'])
    expect(carried).toEqual([])
    // 120 - 25; 20 + 60 - 10 - 12 without the 30 of the body armour.
    expect(character).toEqual({ attributes: { strength: 95 }, rest: { fire: 58 } })
    expect(strength(set, character)).toMatchObject({ have: 120, need: 150, missing: 30, state: 'missed' })
    // The sums go on counting the item, so its resistance is there once it can be used.
    expect(buildResistances(buildGearStats(counted(set)), character).rows[0]!.total).toBe(50)
  })

  it('leaves out what needs a higher level', () => {
    expect(match(GEAR, { level: 50, attributes: { strength: 130 } })).toMatchObject({ character: { level: 50, attributes: { strength: 105 } }, unusable: [{ place: 'helmet' }] })
  })

  it('names an item that is out and would carry itself', () => {
    const set = gearOf({ helmet: item('Helmets', '100 Str', '+15 to Strength') })
    const { character, unusable, carried } = match(set, { attributes: { strength: 90 } })
    expect([character, unusable.length, carried.length]).toEqual([withStrength(90), 1, 1])
    // The game keeps it out until there are 100 without it.
    expect(strength(set, character)).toMatchObject({ have: 105, state: 'met' })
  })

  it('does not take an item for unusable when a line changes what it needs', () => {
    const set = gearOf({ helmet: item('Helmets', '100 Str', '+15 to Strength'), ring1: item('Rings', '', 'Equipment has no Attribute Requirements') })
    expect(match(set, { attributes: { strength: 40 } })).toMatchObject({ character: withStrength(25), unusable: [] })
  })

  it('asks when less is left than any class starts with', () => {
    expect(match(GEAR, { attributes: { strength: 131, dexterity: 12, intelligence: 11 } }).low).toEqual([{ attribute: 'intelligence', rest: 6 }])
  })

  it('needs nothing at all', () => {
    expect(match(createGearSet(), {})).toEqual({ character: undefined, unusable: [], carried: [], low: [] })
  })
})
