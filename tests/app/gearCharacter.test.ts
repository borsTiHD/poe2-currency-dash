import { describe, expect, it } from 'vitest'
import { ATTRIBUTE_RANGE, bonusAttribute, bonusResistances, cleanCharacter, countBonuses, hasBonus, LEVEL_RANGE, MAXIMUM_RANGE, REST_RANGE, withBonus, type GearCharacter } from '~/utils/gearCharacter'
import { activeGearSet, addSets, buildArmouryExport, copyGearSet, createGearEntry, createGearSet, emptyArmoury, parseArmoury, parseArmouryImport, putEntry, replaceSet, revertChange, serializeArmoury, withCharacter, type ArmouryStore, type GearSet } from '~/utils/gearStore'
import { GEAR_ITEMS } from './gearTexts'

const CHARACTER: GearCharacter = {
  stage: 'act5',
  bonuses: { blackjaw: false, vorana: true },
  trials: { fireTrial: 'attribute', coldTrial: 'resistance' },
  rest: { fire: 12, chaos: 0, cold: -4 },
  maximum: { lightning: 1 },
  level: 92,
  attributes: { strength: 114, intelligence: 0 }
}
const storeOf = (...sets: GearSet[]): ArmouryStore => ({ version: 1, activeSet: sets[0]!.id, sets })
const setOf = (character?: GearCharacter) => withCharacter(putEntry(createGearSet('Endgame'), 'ring1', createGearEntry(GEAR_ITEMS.qualityRing)), character)
const edit = (store: ArmouryStore, character?: GearCharacter) => replaceSet(store, withCharacter(activeGearSet(store), character))

describe('settings of the character', () => {
  it('are stored with their set, and sets without them stay as they are', () => {
    const store = storeOf(setOf(CHARACTER), setOf())
    expect(parseArmoury(serializeArmoury(store))).toEqual(store)
    expect(serializeArmoury(storeOf(setOf()))).not.toContain('character')
    expect(parseArmoury(serializeArmoury(storeOf(setOf()))).sets[0]).not.toHaveProperty('character')
  })

  it('go along with copies and files', () => {
    const set = setOf(CHARACTER)
    expect(copyGearSet(set, 'Copy').character).toEqual(CHARACTER)
    expect(copyGearSet(setOf(), 'Copy')).not.toHaveProperty('character')
    const imported = parseArmouryImport(buildArmouryExport([set, setOf()]))!
    expect(imported.sets.map(({ character }) => character)).toEqual([CHARACTER, undefined])
    expect(imported.skipped).toBe(0)
  })

  it('are checked field by field, because files come from anybody', () => {
    expect(cleanCharacter({
      stage: 'act9',
      bonuses: { beira: 'yes', garukhan: false, sulphite: true },
      trials: { fireTrial: 'gold', lightningTrial: 'attribute', __proto__: { coldTrial: 'attribute' } },
      rest: { fire: 1e9, cold: -1e9, lightning: '12', chaos: NaN, physical: 3 },
      maximum: { fire: 1e9, cold: -1e9, lightning: 0, chaos: 1.4 },
      level: 1e9,
      attributes: { strength: 1e9, dexterity: '12', intelligence: -1e9, all: 3 },
      more: 'x'
    })).toEqual({
      bonuses: { garukhan: false },
      trials: { lightningTrial: 'attribute' },
      rest: { fire: REST_RANGE.max, cold: REST_RANGE.min },
      maximum: { fire: MAXIMUM_RANGE.max, cold: MAXIMUM_RANGE.min, chaos: 1 },
      level: LEVEL_RANGE.max,
      attributes: { strength: ATTRIBUTE_RANGE.max, intelligence: ATTRIBUTE_RANGE.min }
    })
    for (const value of [undefined, null, 'act1', [], {}, { stage: 'endgame' }, { rest: [], bonuses: null }, { level: '92', attributes: [] }]) expect(cleanCharacter(value)).toBeUndefined()
  })

  it('keep a switch of the visitor through every stage and follow the progress otherwise', () => {
    const off = withBonus({ stage: 'act3' }, 'beira', false)
    expect(off).toEqual({ stage: 'act3', bonuses: { beira: false } })
    expect(hasBonus({ ...off, stage: 'act1' }, 'beira')).toBe(false)
    expect([hasBonus(off, 'garukhan'), hasBonus(off, 'blackjaw'), hasBonus({ ...off, stage: 'act4' }, 'blackjaw')]).toEqual([true, false, true])
    // Back to the suggestion nothing is left to store.
    expect(withBonus(off, 'beira', true)).toEqual({ stage: 'act3' })
    expect(withBonus(undefined, 'vorana', true)).toEqual({ bonuses: { vorana: true } })
  })

  it('count the bonuses and the attributes of the tattoos', () => {
    expect([countBonuses(), countBonuses({ stage: 'act1' }), countBonuses(CHARACTER)]).toEqual([3, 0, 5])
    expect(bonusResistances(CHARACTER)).toEqual({ fire: 5, cold: 20, lightning: 15, chaos: 0 })
    expect([bonusAttribute(CHARACTER, 'strength'), bonusAttribute(CHARACTER, 'intelligence'), bonusAttribute(undefined, 'strength')]).toEqual([5, 0, 0])
  })
})

describe('undo', () => {
  it('takes back one change of the character and keeps the others', () => {
    const before = storeOf(setOf({ rest: { fire: 5 } }))
    const matched = edit(before, { rest: { fire: 20, cold: 7 }, maximum: { fire: 1 } })
    const later = edit(matched, { ...activeGearSet(matched).character, stage: 'act6', trials: { fireTrial: 'resistance' }, rest: { fire: 20, cold: 7, chaos: 3 } })
    expect(activeGearSet(revertChange(later, before, matched)).character).toEqual({ stage: 'act6', trials: { fireTrial: 'resistance' }, rest: { fire: 5, chaos: 3 } })
    expect(activeGearSet(revertChange(matched, before, matched)).character).toEqual({ rest: { fire: 5 } })
    expect(activeGearSet(revertChange(edit(before), before, edit(before))).character).toEqual({ rest: { fire: 5 } })
  })

  it('takes back level and attributes one by one', () => {
    const before = storeOf(setOf({ level: 90, attributes: { strength: 5 } }))
    const matched = edit(before, { level: 92, attributes: { strength: 20, dexterity: 7 } })
    const later = edit(matched, { level: 93, attributes: { strength: 20, dexterity: 7, intelligence: 3 } })
    expect(activeGearSet(revertChange(later, before, matched)).character).toEqual({ level: 90, attributes: { strength: 5, intelligence: 3 } })
    const typed = edit(before, { level: 90, attributes: { strength: 6 } })
    expect(activeGearSet(revertChange(edit(typed, { level: 91, attributes: { strength: 6 } }), before, typed)).character).toEqual({ level: 91, attributes: { strength: 5 } })
  })

  it('of an item leaves the character alone', () => {
    const before = storeOf(setOf())
    const swapped = replaceSet(before, putEntry(activeGearSet(before), 'helmet', createGearEntry('x')))
    const later = edit(swapped, CHARACTER)
    const undone = activeGearSet(revertChange(later, before, swapped))
    expect(undone.slots.helmet).toBeUndefined()
    expect(undone.character).toEqual(CHARACTER)
  })

  it('of a new set keeps it once its character was entered', () => {
    const before = emptyArmoury()
    const added = addSets(before, [createGearSet('New')])
    expect(revertChange(added, before, added).sets).toHaveLength(1)
    expect(revertChange(edit(added, CHARACTER), before, added).sets).toHaveLength(2)
  })
})
