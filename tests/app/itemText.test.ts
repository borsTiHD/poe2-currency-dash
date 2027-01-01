import { describe, expect, it } from 'vitest'
import { parseItemText } from '~/utils/itemText'
import { GEAR_ITEMS } from './gearTexts'
import { CHEST_TEXT, EXAMPLE_ITEMS } from './itemTexts'

function parse(text: string) {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  return result.item
}

describe('parseItemText', () => {
  it('reads a rare item with the detailed mod descriptions', () => {
    const item = parse(CHEST_TEXT)
    expect(item).toMatchObject({
      itemClass: 'Body Armours',
      rarity: 'rare',
      name: 'Gloom Hide',
      baseType: 'Soldier Cuirass',
      itemLevel: 80,
      quality: 20,
      sockets: 3,
      corrupted: false,
      properties: { armour: 1748 }
    })
    expect(item.mods.map(mod => [mod.kind, mod.lines])).toEqual([
      ['rune', ['36% increased Armour, Evasion and Energy Shield', '5% increased maximum Life']],
      ['explicit', ['+250 to maximum Life']],
      ['desecrated', ['+188 to Armour']],
      ['crafted', ['77% increased Armour']],
      ['explicit', ['+39% to Cold Resistance']],
      ['explicit', ['+32 to Strength']],
      ['explicit', ['+34% to Fire Resistance']]
    ])
  })

  it('calculates the damage per second of weapons', () => {
    const item = parse([
      'Item Class: Bows', 'Rarity: Rare', 'Doom Thirst', 'Warmonger Bow', '--------',
      'Physical Damage: 100-200 (augmented)', 'Elemental Damage: 10-20 (augmented), 5-95 (augmented)',
      'Critical Hit Chance: 6.50%', 'Attacks per Second: 1.20', '--------', 'Requires: Level 77, 212 Dex', '--------',
      'Item Level: 81', '--------', 'Adds 12(10-14) to 20(18-24) Physical Damage', '--------', 'Corrupted'
    ].join('\r\n'))
    expect(item.properties.physicalDps).toBeCloseTo(180)
    expect(item.properties.elementalDps).toBeCloseTo(78)
    expect(item.properties.critChance).toBe(6.5)
    expect(item.corrupted).toBe(true)
    expect(item.mods).toEqual([{ kind: 'explicit', marked: false, lines: ['Adds 12 to 20 Physical Damage'] }])
  })

  it('finds the base type of magic items only when the affix names are known', () => {
    const head = ['Item Class: Belts', 'Rarity: Magic', 'Prime Heavy Belt of the Ox', '--------', 'Item Level: 82', '--------']
    expect(parse([...head, '{ Prefix Modifier "Prime" (Tier: 1) — Life }', '+100(90-110) to maximum Life', '{ Suffix Modifier "of the Ox" (Tier: 3) }', '+20(18-22) to Strength'].join('\n')).baseType).toBe('Heavy Belt')
    expect(parse([...head, '+100 to maximum Life'].join('\n')).baseType).toBeUndefined()
    expect(parse([...head, 'Cannot be Frozen'].join('\n')).baseType).toBeUndefined()
    const quiver = ['Item Class: Quivers', 'Rarity: Magic', 'Primed Quiver', '--------', 'Item Level: 80', '--------', 'Can only be equipped if you are wielding a Bow.']
    expect(parse(quiver.join('\n')).baseType).toBe('Primed Quiver')
  })

  it('reads normal, unidentified and implicit lines', () => {
    const normal = parse(['Item Class: Belts', 'Rarity: Normal', 'Superior Heavy Belt', '--------', 'Quality: +12%', '--------', 'Item Level: 82', '--------', '25% increased Stun Threshold (implicit)'].join('\n'))
    expect(normal).toMatchObject({ rarity: 'normal', baseType: 'Heavy Belt', quality: 12 })
    expect(normal.name).toBeUndefined()
    expect(normal.mods).toEqual([{ kind: 'implicit', marked: true, lines: ['25% increased Stun Threshold'] }])
    const unidentified = parse(['Item Class: Rings', 'Rarity: Rare', 'Ruby Ring', '--------', 'Item Level: 70', '--------', 'Unidentified'].join('\n'))
    expect(unidentified).toMatchObject({ unidentified: true, baseType: 'Ruby Ring', mods: [] })
  })

  it('tells corruptions and granted skills from ordinary mods', () => {
    expect(parse(EXAMPLE_ITEMS.helmet)).toMatchObject({
      corrupted: true,
      mods: expect.arrayContaining([{ kind: 'enchant', marked: true, lines: ['+20 to Spirit'] }])
    })
    expect(parse(EXAMPLE_ITEMS.sword).mods).toContainEqual({ kind: 'skill', marked: true, lines: ['Grants Skill: Level 18 Blood Pool'] })
    const unique = parse(['Item Class: Wands', 'Rarity: Unique', 'Name', 'Base', '--------', 'Grants Skill: Level 5 Unleash', 'Grants Skill: Unleash', '10% increased Cast Speed'].join('\n'))
    expect(unique.mods.map(mod => [mod.kind, mod.lines])).toEqual([
      ['skill', ['Grants Skill: Level 5 Unleash']],
      ['explicit', ['Grants Skill: Unleash', '10% increased Cast Speed']]
    ])
  })

  it('leaves out the values of flasks and charms and the additions of the detailed text', () => {
    expect(parse(EXAMPLE_ITEMS.charm).mods.map(mod => mod.lines)).toEqual([
      ['Grants Immunity to Freeze'],
      ['Used when you become Frozen'],
      ['Recover 42 Life when Used'],
      ['25% increased Charges gained'],
      ['Used automatically when condition is met. Can only hold charges while in belt. Refill at Wells or by killing monsters.']
    ])
    expect(parse(EXAMPLE_ITEMS.jewel).mods.slice(0, 2).map(mod => mod.lines)).toEqual([['Grants Lesser Bewitchment Affinity'], ['Grants Moderate Enhancement Affinity']])
    const flask = parse(['Item Class: Life Flasks', 'Rarity: Normal', 'Ultimate Life Flask', '--------', 'Recovers 1104 (augmented) Life over 3 Seconds', 'Consumes 10 of 75 Charges on use', 'Currently has 75 Charges'].join('\n'))
    expect(flask.mods).toEqual([])
  })

  it('keeps the values of the text and the ones strengthened by quality', () => {
    const strengthened = parse(GEAR_ITEMS.qualityRing).mods.filter(mod => mod.increase)
    expect(strengthened).toEqual([
      { kind: 'implicit', marked: true, lines: ['+7% to all Elemental Resistances'], increase: 20, strengthened: ['+8% to all Elemental Resistances'] },
      { kind: 'explicit', marked: true, tier: 1, affix: 'suffix', lines: ['+16% to all Elemental Resistances'], increase: 20, strengthened: ['+19% to all Elemental Resistances'] }
    ])
    expect(parse(EXAMPLE_ITEMS.ring).mods.flatMap(mod => mod.strengthened ?? [])).toEqual(['+120 to maximum Life', 'Gain 37 Life per enemy killed'])
  })

  it('rounds strengthened values down to the decimals of the mod', () => {
    const strengthen = (line: string, header = '{ Suffix Modifier "of X" (Tier: 1) — Life — 20% Increased }') =>
      parse(['Item Class: Rings', 'Rarity: Rare', 'A', 'Ruby Ring', '--------', header, line].join('\n')).mods[0]!.strengthened?.[0]
    expect(strengthen('Leech 7.41(7-7.9)% of Physical Attack Damage as Life')).toBe('Leech 8.89% of Physical Attack Damage as Life')
    // The range shows the decimal a round value leaves out.
    expect(strengthen('Leech 7(7-7.9)% of Physical Attack Damage as Life')).toBe('Leech 8.4% of Physical Attack Damage as Life')
    expect(strengthen('Adds 15(13-19) to 30(27-32) Fire damage to Attacks')).toBe('Adds 18 to 36 Fire damage to Attacks')
    expect(strengthen('+100(90-110) to maximum Life', '{ Prefix Modifier "X" (Tier: 1) — 10% Increased }')).toBe('+110 to maximum Life')
    expect(strengthen('-10(-15--5)% to Fire Resistance')).toBe('-12% to Fire Resistance')
    expect(strengthen('Recover 5% Life on Kill — Unscalable Value')).toBe('Recover 5% Life on Kill')
    expect(strengthen('+100(90-110) to maximum Life', '{ Prefix Modifier "20% Increased" (Tier: 1) — Life }')).toBeUndefined()
  })

  it('reads anointments as enchantments and flask values with a decimal comma', () => {
    expect(parse(GEAR_ITEMS.anointedAmulet).mods[0]).toEqual({ kind: 'enchant', marked: true, lines: ['Allocates Bestial Rage'] })
    for (const flask of [GEAR_ITEMS.uniqueManaFlask, GEAR_ITEMS.magicManaFlask, GEAR_ITEMS.magicLifeFlask, GEAR_ITEMS.normalLifeFlask]) {
      expect(parse(flask).mods.flatMap(mod => mod.lines).filter(line => /^(?:Recovers|Consumes|Currently)/.test(line))).toEqual([])
    }
  })

  it('finds the base type of all copied gear, also of magic items', () => {
    expect(Object.values(GEAR_ITEMS).map(text => parse(text).baseType)).toEqual([
      'Prismatic Ring', 'Ornate Belt', 'Fine Belt', 'Heavy Belt', 'Lapis Amulet', 'Solar Amulet', 'Stellar Amulet', 'Primed Quiver',
      'Fang Talisman', 'Primed Quiver', 'Oracular Focus', 'Druidic Focus', 'Ultimate Life Flask', 'Ultimate Life Flask',
      'Transcendent Mana Flask', 'Ultimate Mana Flask', 'Diamond', 'Diamond', 'Ruby', 'Mammoth Targe', 'Mosaic Targe',
      'Stoic Crest Shield', 'Array Buckler', 'Gutspike Buckler'
    ])
  })

  it('keeps the whole name of magic items', () => {
    const names = Object.entries(GEAR_ITEMS).map(([name, text]) => [name, parse(text).magicName]).filter(([, name]) => name)
    expect(Object.fromEntries(names)).toEqual({
      magicAmulet: 'Resolute Stellar Amulet of the Walrus',
      magicQuiver: 'Tempered Primed Quiver of Valour',
      manaFocus: 'Aqua Oracular Focus of Elation',
      castFocus: 'Druidic Focus of Talent',
      magicLifeFlask: 'Bubbling Ultimate Life Flask of the Practitioner',
      magicManaFlask: 'Hearty Ultimate Mana Flask',
      magicTarge: 'Legend\'s Mammoth Targe'
    })
  })

  it('reads what flasks and charms do, without the charges they have left', () => {
    expect(parse(GEAR_ITEMS.magicLifeFlask).usage).toEqual(['Recovers 1104 Life over 3 Seconds', 'Consumes 8 of 75 Charges on use'])
    expect(parse(GEAR_ITEMS.uniqueManaFlask).usage).toEqual(['Recovers 881 Mana over 11,70 Seconds', 'Consumes 10 of 30 Charges on use'])
    expect(parse(EXAMPLE_ITEMS.charm).usage).toEqual(['Lasts 3 Seconds', 'Consumes 40 of 40 Charges on use', 'Grants Immunity to Freeze'])
    expect(parse(GEAR_ITEMS.qualityRing).usage).toEqual([])
  })

  it('reads the price and the limit', () => {
    expect(parse(GEAR_ITEMS.rareBelt).price).toEqual({ amount: 10, currency: 'exalted' })
    expect(parse(GEAR_ITEMS.crestShield).price).toEqual({ amount: 1, currency: 'aug' })
    expect(parse(GEAR_ITEMS.qualityRing).price).toBeUndefined()
    const priceOf = (note: string) => parse(`${GEAR_ITEMS.qualityRing}\n--------\nNote: ${note}`).price
    expect(priceOf('~price 1.5 divine')).toEqual({ amount: 1.5, currency: 'divine' })
    expect(priceOf('~b/o 1/4 divine')).toEqual({ amount: 0.25, currency: 'divine' })
    expect(priceOf('~b/o 3 Greater-Exalted-Orb')).toEqual({ amount: 3, currency: 'greater-exalted-orb' })
    for (const note of ['for my witch', '~b/o 0 chaos', '~b/o 1/0 chaos', '~b/o chaos', '~skip']) expect(priceOf(note), note).toBeUndefined()
    expect(parse(GEAR_ITEMS.corruptedJewel).limit).toBe(1)
    expect(parse(GEAR_ITEMS.rareJewel).limit).toBeUndefined()
  })

  it('names the reason for texts it cannot use', () => {
    expect(parseItemText('  ')).toEqual({ ok: false, problem: 'empty' })
    expect(parseItemText('hello world')).toEqual({ ok: false, problem: 'unknown' })
    expect(parseItemText('Gegenstandsklasse: Gürtel\nSeltenheit: Selten\nX\nY\n--------\nGegenstandsstufe: 80')).toEqual({ ok: false, problem: 'language' })
  })
})
