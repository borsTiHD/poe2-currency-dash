import { describe, expect, it } from 'vitest'
import { parseItemText } from '~/utils/itemText'
import { CHEST_TEXT } from './itemTexts'

function parse(text: string) {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  return result.item
}

describe('parseItemText', () => {
  it('reads a rare item with the advanced mod descriptions', () => {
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
  })

  it('reads normal, unidentified and implicit lines', () => {
    const normal = parse(['Item Class: Belts', 'Rarity: Normal', 'Superior Heavy Belt', '--------', 'Quality: +12%', '--------', 'Item Level: 82', '--------', '25% increased Stun Threshold (implicit)'].join('\n'))
    expect(normal).toMatchObject({ rarity: 'normal', baseType: 'Heavy Belt', quality: 12 })
    expect(normal.name).toBeUndefined()
    expect(normal.mods).toEqual([{ kind: 'implicit', marked: true, lines: ['25% increased Stun Threshold'] }])
    const unidentified = parse(['Item Class: Rings', 'Rarity: Rare', 'Ruby Ring', '--------', 'Item Level: 70', '--------', 'Unidentified'].join('\n'))
    expect(unidentified).toMatchObject({ unidentified: true, baseType: 'Ruby Ring', mods: [] })
  })

  it('names the reason for texts it cannot use', () => {
    expect(parseItemText('  ')).toEqual({ ok: false, problem: 'empty' })
    expect(parseItemText('hello world')).toEqual({ ok: false, problem: 'unknown' })
    expect(parseItemText('Gegenstandsklasse: Gürtel\nSeltenheit: Selten\nX\nY\n--------\nGegenstandsstufe: 80')).toEqual({ ok: false, problem: 'language' })
  })
})
