import { describe, expect, it } from 'vitest'
import { CHARM_SLOTS, GEAR_COLUMNS, GEAR_LAYOUT, GEAR_ROWS, GEAR_SLOT_IDS, charmLayout, findFreePlace, findGearTarget, fitsPlace, gearSlotsFor, otherWeaponSlots, weaponSlotOf, shownCharmSlots, type GearSlotId, type WeaponSet } from '~/utils/gearSlots'
import { ITEM_CLASS_OPTIONS, gearKindOf, type GearKind } from '~/utils/itemClasses'
import { parseItemText } from '~/utils/itemText'
import { GEAR_ITEMS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const classOf = (text: string) => {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  return result.item.itemClass
}
type Worn = GearSlotId[] | Partial<Record<GearSlotId, GearKind | undefined>>
const stateOf = (worn: Worn, weaponSet: WeaponSet = 1) => ({
  weaponSet,
  isTaken: (slot: GearSlotId) => Array.isArray(worn) ? worn.includes(slot) : slot in worn,
  kindIn: (slot: GearSlotId) => Array.isArray(worn) ? undefined : worn[slot]
})
const target = (itemClass: string, worn: Worn = [], { weaponSet, picked }: { weaponSet?: WeaponSet, picked?: GearSlotId } = {}) =>
  findGearTarget(itemClass, { ...stateOf(worn, weaponSet), picked })

describe('gear slots', () => {
  it('finds the slot of every copied item', () => {
    const places = Object.fromEntries(Object.entries({ ...GEAR_ITEMS, ...EXAMPLE_ITEMS }).map(([name, text]) => {
      const found = target(classOf(text))
      return [name, found.kind === 'free' ? found.place : found.kind]
    }))
    expect(places).toEqual({
      qualityRing: 'ring1',
      uniqueBelt: 'belt',
      rareBelt: 'belt',
      normalBelt: 'belt',
      anointedAmulet: 'amulet',
      spiritAmulet: 'amulet',
      magicAmulet: 'amulet',
      rareQuiver: 'off1',
      talisman: 'main1',
      magicQuiver: 'off1',
      manaFocus: 'off1',
      castFocus: 'off1',
      normalLifeFlask: 'lifeFlask',
      magicLifeFlask: 'lifeFlask',
      uniqueManaFlask: 'manaFlask',
      magicManaFlask: 'manaFlask',
      corruptedJewel: 'jewels',
      affinityJewel: 'jewels',
      rareJewel: 'jewels',
      magicTarge: 'off1',
      rareTarge: 'off1',
      crestShield: 'off1',
      socketedBuckler: 'off1',
      thornsBuckler: 'off1',
      chest: 'body',
      sword: 'main1',
      gloves: 'gloves',
      boots: 'boots',
      ring: 'ring1',
      helmet: 'helmet',
      charm: 'charm1',
      jewel: 'jewels'
    })
  })

  it('knows every item class', () => {
    const notGear = ITEM_CLASS_OPTIONS.map(option => option.label).filter(label => !gearKindOf(label))
    expect(notGear).toEqual(['Waystones', 'Tablet', 'Relics'])
    for (const label of [...notGear, 'Stackable Currency', '']) expect(target(label)).toEqual({ kind: 'notGear' })
  })

  it('fills rings and charms one after the other, then asks', () => {
    expect(target('Rings', ['ring1'])).toEqual({ kind: 'free', place: 'ring2' })
    expect(target('Rings', ['ring2'])).toEqual({ kind: 'free', place: 'ring1' })
    expect(target('Rings', ['ring1', 'ring2'])).toEqual({ kind: 'taken', slot: 'ring1', options: ['ring1', 'ring2'] })
    expect(target('Charms', ['charm1', 'charm2'])).toEqual({ kind: 'free', place: 'charm3' })
    expect(target('Belts', ['belt'])).toEqual({ kind: 'taken', slot: 'belt', options: ['belt'] })
  })

  it('puts weapons into the active set and offers the other places when it is taken', () => {
    expect(target('Wands', [], { weaponSet: 2 })).toEqual({ kind: 'free', place: 'main2' })
    expect(target('Wands', ['main2'], { weaponSet: 2 })).toEqual({ kind: 'taken', slot: 'main2', options: ['main2', 'off2', 'main1', 'off1', 'main3', 'off3'] })
    expect(target('Bows', ['main1'])).toEqual({ kind: 'taken', slot: 'main1', options: ['main1', 'main2', 'main3'] })
    expect(target('Foci', ['off1'])).toEqual({ kind: 'taken', slot: 'off1', options: ['off1', 'off2', 'off3'] })
    // A shield next to a two-handed weapon is not forbidden, some mods allow it.
    expect(target('Shields', ['main1'])).toEqual({ kind: 'free', place: 'off1' })
  })

  it('puts a second one-handed weapon into the free off hand', () => {
    expect(target('One Hand Swords', { main1: 'oneHand' })).toEqual({ kind: 'free', place: 'off1' })
    expect(target('Wands', { main1: 'twoHand', main2: 'oneHand' }, { weaponSet: 2 })).toEqual({ kind: 'free', place: 'off2' })
    expect(target('Wands', { main1: 'oneHand' }, { picked: 'main1' })).toMatchObject({ kind: 'taken', slot: 'main1' })
    // Off hand taken, two-handed weapons, and a wish or unreadable text in the main hand: ask.
    for (const worn of [{ main1: 'oneHand', off1: 'offHand' }, { main1: 'twoHand' }, { main1: undefined }] as const) expect(target('Wands', worn)).toMatchObject({ kind: 'taken', slot: 'main1' })
    expect(target('Bows', { main1: 'oneHand' })).toMatchObject({ kind: 'taken', slot: 'main1' })
  })

  it('shows three charms and one more as soon as they are taken, up to six', () => {
    const shown = (...taken: GearSlotId[]) => shownCharmSlots(slot => taken.includes(slot)).length
    expect([shown(), shown('charm1', 'charm3'), shown('charm1', 'charm2', 'charm3')]).toEqual([3, 3, 4])
    // A gap in front of the last one is the free slot.
    expect([shown('charm1', 'charm5'), shown('charm1', 'charm2', 'charm3', 'charm4', 'charm5'), shown(...CHARM_SLOTS)]).toEqual([5, 6, 6])
    expect(target('Charms', ['charm1', 'charm2', 'charm3'])).toEqual({ kind: 'free', place: 'charm4' })
    expect(target('Charms', [...CHARM_SLOTS])).toEqual({ kind: 'taken', slot: 'charm1', options: [...CHARM_SLOTS] })
    expect(target('Charms', ['charm1'], { picked: 'charm1' })).toEqual({ kind: 'taken', slot: 'charm1', options: ['charm1', 'charm2', 'charm3'] })
    expect(target('Charms', [], { picked: 'charm6' })).toEqual({ kind: 'free', place: 'charm1' })
  })

  it('finds a place for one more of the same item', () => {
    const free = (itemClass: string, worn: Worn, weaponSet?: WeaponSet) => findFreePlace(itemClass, stateOf(worn, weaponSet))
    expect(free('One Hand Swords', { main1: 'oneHand' })).toBe('off1')
    expect(free('One Hand Swords', { main1: 'oneHand', off1: 'offHand' })).toBe('main2')
    expect(free('One Hand Swords', { main1: 'twoHand', main2: 'oneHand' })).toBe('off2')
    expect(free('Bows', { main1: 'twoHand' })).toBe('main2')
    expect(free('Rings', ['ring1'])).toBe('ring2')
    expect(free('Rings', ['ring1', 'ring2'])).toBeUndefined()
    expect(free('Jewels', [])).toBe('jewels')
    expect(free('Belts', ['belt'])).toBeUndefined()
  })

  it('prefers the slot that was clicked, as long as the item fits', () => {
    expect(target('Rings', [], { picked: 'ring2' })).toEqual({ kind: 'free', place: 'ring2' })
    expect(target('Rings', ['ring1'], { picked: 'ring1' })).toMatchObject({ kind: 'taken', slot: 'ring1' })
    expect(target('Wands', ['main1'], { picked: 'off1' })).toEqual({ kind: 'free', place: 'off1' })
    expect(target('Bows', [], { picked: 'main3' })).toEqual({ kind: 'free', place: 'main3' })
    expect(target('Bows', [], { picked: 'off1' })).toEqual({ kind: 'free', place: 'main1' })
    expect(target('Helmets', [], { picked: 'ring1' })).toEqual({ kind: 'free', place: 'helmet' })
  })

  it('checks a given place', () => {
    expect(fitsPlace('Jewels', 'jewels')).toBe(true)
    expect(fitsPlace('Rings', 'jewels')).toBe(false)
    expect(fitsPlace('Bows', 'main3')).toBe(true)
    expect(fitsPlace('Two Hand Swords', 'off1')).toBe(false)
    expect(gearSlotsFor('Jewels')).toEqual([])
  })

  it('lays out every slot once and without overlaps', () => {
    for (const [active, taken] of [[1, 0], [2, 3], [3, 6]] as const) {
      const others = otherWeaponSlots(active)
      const charms = charmLayout(slot => (CHARM_SLOTS.slice(0, taken) as GearSlotId[]).includes(slot))
      const shown = [...Object.keys(GEAR_LAYOUT).map(id => id === 'main' || id === 'off' ? `${id}${active}` : id), ...[...others, ...charms].map(({ slot }) => slot)]
      expect(shown.sort()).toEqual(GEAR_SLOT_IDS.filter(id => !(CHARM_SLOTS.slice(charms.length) as GearSlotId[]).includes(id)).sort())
      expect(charms.every(({ area }) => area.column >= 6 && area.column <= 10 && area.row + area.height - 1 <= GEAR_ROWS)).toBe(true)
      const cells = [...Object.values(GEAR_LAYOUT), ...[...others, ...charms].map(other => other.area)].flatMap(({ column, row, width, height }) =>
        Array.from({ length: width * height }, (_, i) => `${column + i % width}.${row + Math.floor(i / width)}`))
      expect(new Set(cells).size).toBe(cells.length)
    }
    for (const { column, row, width, height } of Object.values(GEAR_LAYOUT)) {
      expect(column + width - 1).toBeLessThanOrEqual(GEAR_COLUMNS)
      expect(row + height - 1).toBeLessThanOrEqual(GEAR_ROWS)
    }
    expect(weaponSlotOf('off3')).toEqual({ hand: 'off', set: 3 })
    expect(weaponSlotOf('ring1')).toBeUndefined()
  })
})
