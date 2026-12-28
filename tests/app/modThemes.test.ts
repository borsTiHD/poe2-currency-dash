import { describe, expect, it } from 'vitest'
import { labelRow } from '~/utils/itemEditor'
import { modTheme, rowTheme, type ModTheme } from '~/utils/modThemes'

describe('themes of mods', () => {
  it.each<[string, ModTheme]>([
    ['# to maximum Life', 'life'],
    ['Leeches #% of Physical Damage as Life', 'life'],
    ['Gain # Mana per enemy killed', 'mana'],
    ['#% increased Armour, Evasion and Energy Shield', 'defence'],
    ['#% to Fire Resistance', 'fire'],
    ['Adds # to # Fire damage to Attacks', 'fire'],
    ['#% chance for Spell Skills to fire 2 additional Projectiles', 'damage'],
    ['Bow Attacks have #% chance to fire an additional Projectile', 'damage'],
    ['Gain #% of Damage as Extra Cold Damage', 'cold'],
    ['#% increased chance to Shock', 'lightning'],
    ['#% to Fire and Cold Resistances', 'elemental'],
    ['#% to all Elemental Resistances', 'elemental'],
    ['#% increased Magnitude of Poison you inflict', 'chaos'],
    ['#% increased Physical Damage', 'damage'],
    ['#% increased Critical Hit Chance', 'critical'],
    ['#% increased Attack Speed (Local)', 'speed'],
    ['# to all Attributes', 'attribute'],
    ['Minions have #% increased maximum Life', 'skill'],
    ['# to Level of all Attack Skills', 'skill'],
    ['Map contains an additional Azmeri Spirit', 'other'],
    ['#% increased Rarity of Items found', 'other']
  ])('%s: %s', (text, theme) => {
    expect(modTheme(text)).toBe(theme)
  })

  it('knows values, totals and granted skills', () => {
    expect(rowTheme(labelRow('total', 'elementalResistance'))).toBe('elemental')
    expect(rowTheme(labelRow('property', 'ar'))).toBe('defence')
    expect(modTheme('Level # Blood Pool', 'skill')).toBe('skill')
  })
})
