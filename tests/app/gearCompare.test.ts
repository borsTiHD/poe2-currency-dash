import { describe, expect, it } from 'vitest'
import { gearStatChanges, readSwap, swapSums, swapWarnings, unknownInSwap, wantsValues, type GearStatChange, type GearSwapScope } from '~/utils/gearCompare'
import type { GearCharacter } from '~/utils/gearCharacter'
import { planBenched } from '~/utils/gearPaste'
import { JEWELS, type GearPlace, type WeaponSet } from '~/utils/gearSlots'
import { createGearEntry, createGearSet, createGearWish, displacedEntries, putEntry, wearEntry, type GearEntry, type GearSet, type WearTarget } from '~/utils/gearStore'
import { gearWishSearch } from '~/utils/gearWish'
import { emptyEditor, labelRow, withRowLimits } from '~/utils/itemEditor'
import { STAT_LIST as list } from './gearSets'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const gear = (...items: Array<[GearPlace, string]>): GearSet => items.reduce((set, [place, text]) => putEntry(set, place, createGearEntry(text)), createGearSet())
const wearNew = (set: GearSet, text: string, target: WearTarget) => wearEntry(set, createGearEntry(text), target)

/** Change of every named value, or whether only one side has it. */
function changes(before: GearSet, after: GearSet, place: GearPlace, scope: GearSwapScope, weaponSet: WeaponSet = 1) {
  const rows = gearStatChanges(...swapSums(readSwap(before, after, weaponSet, list), scope, place))
  const short = ({ only, delta }: GearStatChange) => only ?? delta?.values.map(value => Number(value.toFixed(2)))
  return {
    rows,
    values: Object.fromEntries(rows.filter(({ stat }) => stat.label).map(row => [row.stat.key, short(row)])),
    mods: Object.fromEntries(rows.filter(({ stat }) => !stat.label).map(row => [row.stat.statText, short(row)]))
  }
}

/** Oblivion Knot and the ring of the examples, both with quality. */
const RINGS = gear(['ring1', GEAR_ITEMS.qualityRing], ['helmet', EXAMPLE_ITEMS.helmet])

describe('differences between two items', () => {
  it('compares two rings, checked by hand', () => {
    const after = wearNew(RINGS, EXAMPLE_ITEMS.ring, { place: 'ring1' })
    const expected = {
      // 120 against 123, no mana, 22 + 11 against 8 + 19, 11 against 27 twice, and the sums of them: 55 against 81.
      life: [-3],
      mana: [-105],
      fireResistance: [6],
      coldResistance: [-16],
      lightningResistance: [-16],
      elementalResistance: [-26],
      chaosResistance: [10]
    }
    const item = changes(RINGS, after, 'ring1', 'item')
    expect(item.values).toEqual(expected)
    expect(item.mods).toMatchObject({ 'Adds # to # Physical Damage to Attacks': [7, 14], 'Adds # to # Fire damage to Attacks': [-15, -30] })
    // The rest of the gear stays the same, so only the sums next to it are others.
    const whole = changes(RINGS, after, 'ring1', 'gear')
    expect(whole.values).toEqual(expected)
    expect(whole.rows.find(({ stat }) => stat.key === 'life')!.columns.map(column => column?.values)).toEqual([[75 + 87 + 123], [75 + 87 + 120]])
    expect(whole.rows.find(({ stat }) => stat.key === 'chaosResistance')!.columns.map(column => column?.values)).toEqual([[4], [14]])
  })

  it('takes a free slot as nothing at all', () => {
    const after = wearNew(RINGS, EXAMPLE_ITEMS.ring, { place: 'ring2' })
    expect(changes(RINGS, after, 'ring2', 'item').values).toEqual({ life: [120], fireResistance: [33], coldResistance: [11], lightningResistance: [11], elementalResistance: [55], chaosResistance: [14] })
  })

  it('does not call the damage of a weapon zero when there is none', () => {
    const set = gear(['off1', GEAR_ITEMS.crestShield])
    const after = wearNew(set, TWIN_SWORDS.first, { place: 'off1' })
    expect(changes(set, after, 'off1', 'item').values).toMatchObject({ block: 'before', pdps: 'after', aps: 'after', ar: [-104], es: [-33], life: [-18], fireResistance: [-28], dexterity: [15] })
  })

  it('compares the single values of two swords, and of two flasks', () => {
    const swords = gear(['main1', TWIN_SWORDS.first])
    // (22 + 32) / 2 * 1.65 against (19 + 36) / 2 * 1.59, both rounded like on the item.
    const { values } = changes(swords, wearNew(swords, TWIN_SWORDS.second, { place: 'main1' }), 'main1', 'item')
    expect(values).toMatchObject({ aps: [0.06], dexterity: [-3] })
    expect((values.pdps as number[])[0]).toBeCloseTo(27 * 1.65 - 27.5 * 1.59, 0)
    const flasks = gear(['lifeFlask', GEAR_ITEMS.normalLifeFlask])
    const { mods } = changes(flasks, wearNew(flasks, GEAR_ITEMS.magicLifeFlask, { place: 'lifeFlask' }), 'lifeFlask', 'item')
    expect(mods).toMatchObject({ 'Recovers # Life over # Seconds': [184, 0], 'Consumes # of # Charges on use': [-2, 0] })
  })

  it('compares a jewel with the chosen one, or adds it', () => {
    const jewels = gear([JEWELS, GEAR_ITEMS.rareJewel], [JEWELS, GEAR_ITEMS.affinityJewel])
    const other = GEAR_ITEMS.rareJewel.replace('12(12-18)% increased Critical', '17(12-18)% increased Critical')
    const swapped = wearNew(jewels, other, { place: JEWELS, jewel: jewels.jewels[0]!.id })
    expect(swapped.jewels).toHaveLength(2)
    expect(changes(jewels, swapped, JEWELS, 'item').mods).toEqual({ '#% increased Critical Damage Bonus': [5] })
    const added = wearNew(jewels, other, { place: JEWELS })
    expect(changes(jewels, added, JEWELS, 'gear').mods).toMatchObject({ '#% increased Critical Damage Bonus': [17], '#% increased Stun Buildup': [18] })
  })

  it('says how certain the difference to a wish is', () => {
    const wish = (min?: number, max?: number) => createGearWish(gearWishSearch({ ...emptyEditor(), category: 'accessory.ring', rows: [withRowLimits(labelRow('total', 'life'), min, max, 100)] }))
    const deltaOf = (old: GearEntry, next: GearEntry) => {
      const before = putEntry(createGearSet(), 'ring1', old, 'wish')
      const swap = readSwap(before, putEntry(before, 'ring1', next, 'wish'), 1, list, 'wish')
      return gearStatChanges(...swapSums(swap, 'item', 'ring1')).find(({ stat }) => stat.key === 'life')?.delta
    }
    const ring = createGearEntry(EXAMPLE_ITEMS.ring)
    expect(deltaOf(ring, wish(130))).toEqual({ values: [10], limit: 'min' })
    expect(deltaOf(wish(130), ring)).toEqual({ values: [-10], limit: 'max' })
    expect(deltaOf(wish(100), wish(130))).toBeUndefined()
    expect(deltaOf(wish(undefined, 100), wish(130))).toEqual({ values: [30], limit: 'min' })
  })
})

describe('two-handed weapons', () => {
  const SET = gear(['main1', TWIN_SWORDS.first], ['off1', GEAR_ITEMS.crestShield], ['main2', GEAR_ITEMS.talisman], ['ring1', GEAR_ITEMS.qualityRing])

  it('replaces weapon and shield together', () => {
    const after = wearNew(SET, EXAMPLE_ITEMS.sword, { place: 'main1' })
    expect(after.slots.off1).toBeUndefined()
    expect(after.bench).toEqual([SET.slots.main1, SET.slots.off1])
    // Only the sword goes, or also everything the shield gave.
    expect(changes(SET, after, 'main1', 'item').values).not.toHaveProperty('ar')
    expect(changes(SET, after, 'main1', 'gear').values).toMatchObject({ dexterity: [-15], ar: [-104], es: [-33], life: [-18], fireResistance: [-28], elementalResistance: [-28], block: 'before' })
    expect(readSwap(SET, after, 1, list).gone.map(({ place }) => place)).toEqual(['main1', 'off1'])
  })

  it('keeps the shield when the visitor says so, or when the character already does', () => {
    const both = wearNew(SET, EXAMPLE_ITEMS.sword, { place: 'main1', keepsHands: true })
    expect([both.slots.off1, both.bench]).toEqual([SET.slots.off1, [SET.slots.main1]])
    expect(changes(SET, both, 'main1', 'gear').values).not.toHaveProperty('ar')
    const again = wearNew(both, GEAR_ITEMS.talisman, { place: 'main1' })
    expect(again.slots.off1).toBe(SET.slots.off1)
  })

  it('takes the weapon away for a shield, but not for a quiver', () => {
    const set = gear(['main2', GEAR_ITEMS.talisman])
    const shield = createGearEntry(GEAR_ITEMS.crestShield)
    expect(displacedEntries(set, shield.source, { place: 'off2' })).toEqual([set.slots.main2])
    expect(displacedEntries(set, createGearEntry(GEAR_ITEMS.rareQuiver).source, { place: 'off2' })).toEqual([])
    expect(displacedEntries(set, shield.source, { place: 'off1' })).toEqual([])
  })

  it('only counts the weapon set in question', () => {
    const after = wearNew(SET, TWIN_SWORDS.second, { place: 'main2' })
    expect(changes(SET, after, 'main2', 'gear', 2).values).toMatchObject({ dexterity: [12] })
    expect(changes(SET, after, 'main2', 'gear', 1).rows).toEqual([])
  })
})

describe('what to look at before a swap', () => {
  const warnings = (before: GearSet, after: GearSet, weaponSet: WeaponSet = 1) => swapWarnings(readSwap(before, after, weaponSet, list))

  it('names attributes that go while an item needs them', () => {
    // 12 + 27 intelligence on the amulet, and a focus in another weapon set that needs 91.
    const set = gear(['amulet', GEAR_ITEMS.anointedAmulet], ['off3', GEAR_ITEMS.castFocus], ['body', EXAMPLE_ITEMS.chest])
    const after = wearNew(set, GEAR_ITEMS.spiritAmulet, { place: 'amulet' })
    expect(warnings(set, after)).toMatchObject([{ kind: 'attribute', attribute: 'intelligence', lost: 39, need: { value: 91, sources: [{ place: 'off3' }] } }])
    // Nothing needs intelligence without the focus.
    const alone = gear(['amulet', GEAR_ITEMS.anointedAmulet], ['body', EXAMPLE_ITEMS.chest])
    expect(warnings(alone, wearNew(alone, GEAR_ITEMS.spiritAmulet, { place: 'amulet' }))).toEqual([])
  })

  it('names higher requirements, and those that were not met when it was copied', () => {
    const set = gear(['off1', GEAR_ITEMS.crestShield])
    expect(warnings(set, wearNew(set, GEAR_ITEMS.castFocus, { place: 'off1' }))).toMatchObject([
      // 28 + 10 - 60 against 10 - 60, see `resistances.test.ts`.
      { kind: 'resistance', resistance: 'fire', from: -22, to: -50 },
      { kind: 'unmet', need: { requirement: 'intelligence', value: 91 } },
      { kind: 'need', need: { requirement: 'level', value: 65 } }
    ])
  })

  it('tells only what the swap causes', () => {
    const bow = 'Item Class: Bows\nRarity: Normal\nWarmonger Bow\n--------\nItem Level: 80'
    const set = gear(['main1', bow], ['off1', GEAR_ITEMS.rareQuiver], ['off2', GEAR_ITEMS.magicQuiver])
    const after = wearNew(set, 'Item Class: Quarterstaves\nRarity: Normal\nLong Quarterstaff\n--------\nItem Level: 80', { place: 'main1' })
    expect(warnings(set, after)).toEqual([{ kind: 'notice', notice: { kind: 'quiverWithoutBow', slot: 'off1', set: 1 } }])
  })

  it('knows when there is nothing to compare', () => {
    const unidentified = `${EXAMPLE_ITEMS.ring.split('{')[0]}Unidentified`
    for (const text of [unidentified, 'nothing']) {
      const swap = readSwap(RINGS, wearNew(RINGS, text, { place: 'ring1' }), 1, list)
      expect(unknownInSwap(swap)).toHaveLength(1)
    }
    expect(unknownInSwap(readSwap(RINGS, wearNew(RINGS, EXAMPLE_ITEMS.ring, { place: 'ring1' }), 1, list))).toEqual([])
  })
})

describe('whether an item can still be used after a swap', () => {
  const piece = (itemClass: string, needs: string, ...lines: string[]) =>
    `Item Class: ${itemClass}\nRarity: Unique\nTest Piece\nTest Base\n--------\n${needs ? `Requires: ${needs}\n--------\n` : ''}Item Level: 80\n--------\n${lines.length ? lines.join('\n') : '+1 to Spirit'}`
  const swapped = (set: GearSet, place: GearPlace, text: string, character?: GearCharacter) => {
    const before = { ...set, character }
    return swapWarnings(readSwap(before, wearNew(before, text, { place }), 1, list), character)
  }
  const short = (warnings: ReturnType<typeof swapped>) => warnings.map((warning) => {
    if (warning.kind === 'unusable') return [warning.isNew ? 'new' : 'unusable', warning.item.source.place, warning.item.onlyWith, ...warning.item.shortages.map(({ value, have }) => [value, have])]
    if (warning.kind === 'putOn') return [warning.isMaybe ? 'maybe' : 'putOn', ...warning.shortages.map(({ value, have }) => [value, have])]
    return [warning.kind]
  })
  const withStrength = (rest: number): GearCharacter => ({ attributes: { strength: rest } })
  const SET = gear(['ring1', piece('Rings', '', '+20 to Strength')], ['helmet', piece('Helmets', '100 Str')])
  const WEAK_RING = piece('Rings', '', '+5 to Strength')

  it('says it for certain once the attributes are known', () => {
    // 80 + 20 before, 80 + 5 afterwards.
    expect(short(swapped(SET, 'ring1', WEAK_RING, withStrength(80)))).toEqual([['unusable', 'helmet', undefined, [100, 85]]])
    expect(swapped(SET, 'ring1', WEAK_RING, withStrength(95))).toEqual([])
    // It was not enough before, either.
    expect(swapped(SET, 'ring1', WEAK_RING, withStrength(79))).toEqual([])
  })

  it('stays careful and asks for the values without them', () => {
    const warnings = swapped(SET, 'ring1', WEAK_RING)
    expect(warnings).toMatchObject([{ kind: 'attribute', attribute: 'strength', lost: 15, need: { value: 100 } }])
    expect(wantsValues(warnings)).toBe(true)
    // Known, but a line leaves it open: more values would not help.
    const open = putEntry(SET, 'amulet', createGearEntry(piece('Amulets', '', '10% increased Strength')))
    const unclear = swapped(open, 'ring1', WEAK_RING, withStrength(80))
    expect(short(unclear)).toEqual([['attribute']])
    expect(wantsValues(unclear, withStrength(80))).toBe(false)
  })

  it('looks at the other weapon sets', () => {
    const set = gear(['ring1', piece('Rings', '', '+20 to Strength')], ['main1', piece('One Hand Maces', '', '+20 to Strength')], ['main2', piece('One Hand Maces', '90 Str')], ['helmet', piece('Helmets', '100 Str')])
    // Set 1: 80 + 5 + 20, set 2: 80 + 5.
    expect(short(swapped(set, 'ring1', WEAK_RING, withStrength(80)))).toEqual([['unusable', 'main2', undefined, [90, 85]], ['unusable', 'helmet', 2, [100, 85]]])
  })

  it('judges the new item', () => {
    const helmet = piece('Helmets', 'Level 70, 120 (unmet) Str', '+10 to Strength')
    expect(short(swapped(SET, 'helmet', helmet))).toEqual([['unmet'], ['need']])
    // 80 + 20, and 10 of its own do not help enough.
    expect(short(swapped(SET, 'helmet', helmet, { level: 70, ...withStrength(80) }))).toEqual([['new', 'helmet', undefined, [120, 100]]])
    // 110 now, 120 with it.
    expect(short(swapped(SET, 'helmet', helmet, { level: 70, ...withStrength(90) }))).toEqual([['putOn', [120, 110]]])
    expect(swapped(SET, 'helmet', helmet, { level: 70, ...withStrength(100) })).toEqual([])
  })

  it('does not know whether the old item still counts while it is replaced', () => {
    const set = gear(['belt', piece('Belts', '', '+10 to Strength')])
    const belt = piece('Belts', '100 Str', '+12 to Strength')
    // 92 without any belt, 102 with the old one.
    expect(short(swapped(set, 'belt', belt, withStrength(92)))).toEqual([['maybe', [100, 92]]])
    expect(short(swapped(set, 'belt', belt, withStrength(89)))).toEqual([['putOn', [100, 89]]])
  })
})

describe('items of the bench', () => {
  const plan = (set: GearSet, text: string, picked?: Parameters<typeof planBenched>[2]) => planBenched(set, createGearEntry(text), picked)

  it('are always compared, also with a free slot or the same item', () => {
    expect(plan(RINGS, EXAMPLE_ITEMS.ring)).toMatchObject({ kind: 'compare', place: 'ring2', options: ['ring1', 'ring2'] })
    expect(plan(RINGS, GEAR_ITEMS.qualityRing, 'ring1')).toMatchObject({ kind: 'compare', place: 'ring1' })
    expect(plan(RINGS, EXAMPLE_ITEMS.charm)).toMatchObject({ kind: 'compare', place: 'charm1', options: ['charm1', 'charm2', 'charm3'] })
    expect(plan(RINGS, GEAR_ITEMS.rareJewel)).toEqual({ kind: 'compare', place: JEWELS, options: [JEWELS], gear: expect.anything(), role: 'worn' })
    expect(plan(RINGS, 'nothing')).toEqual({ kind: 'problem', problem: 'unknown' })
  })
})
