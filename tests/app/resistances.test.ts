import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import { swapWarnings, readSwap } from '~/utils/gearCompare'
import type { GearCharacter } from '~/utils/gearCharacter'
import type { GearPlace, WeaponSet } from '~/utils/gearSlots'
import { buildGearStats, countedGear, readGearSet } from '~/utils/gearStats'
import { createGearEntry, createGearSet, createGearWish, putEntry, wearEntry, withCharacter, type GearSet } from '~/utils/gearStore'
import { gearWishSearch } from '~/utils/gearWish'
import { emptyEditor, labelRow, statRow, withRowLimits } from '~/utils/itemEditor'
import { RESISTANCE_STAGES, RESISTANCES, type Resistance } from '~/utils/resistanceRules'
import { buildResistances, isPossibleReading, matchWithGame, resistanceOutlook, type ResistanceRow } from '~/utils/resistances'
import { FULL_GEAR, gearOf, STAT_LIST, uniqueItem } from './gearSets'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const sums = (set: GearSet, weaponSet: WeaponSet = 1, withWishes = false) => buildGearStats(countedGear(readGearSet(set, STAT_LIST), weaponSet, withWishes))
const report = (set: GearSet, character?: GearCharacter) => buildResistances(sums(set), character)
const each = <Value>(rows: ResistanceRow[], read: (row: ResistanceRow) => Value) => rows.map(read)
const totals = (set: GearSet, character?: GearCharacter) => each(report(set, character).rows, row => row.total)
const ring = (...lines: string[]) => gearOf({ ring1: uniqueItem('Rings', ...lines) })
const row = (set: GearSet, resistance: Resistance, character?: GearCharacter) => report(set, character).rows[RESISTANCES.indexOf(resistance)]!

/** Gives 100 to every resistance. */
const HUNDRED = ring('+100% to all Elemental Resistances', '+100% to Chaos Resistance')
const NOTHING = createGearSet()

describe('resistances of a character', () => {
  it('calculates the whole character of the examples, checked by hand', () => {
    // Gear 103, 121, 139 and 23, see `gearStats.test.ts`. Three tattoos with 5 each on top of the three bonuses with 10.
    const character: GearCharacter = {
      trials: { fireTrial: 'resistance', coldTrial: 'resistance', lightningTrial: 'resistance' },
      rest: { fire: 12, cold: 12, lightning: 0, chaos: 0 }
    }
    const { rows, notes } = report(FULL_GEAR, character)
    expect(each(rows, ({ gear, bonus, rest, penalty, total, shown, maximum, missing }) => [gear, bonus, rest, penalty, total, shown, maximum, missing])).toEqual([
      [103, 15, 12, 60, 70, 70, 75, 5],
      [121, 15, 12, 60, 88, 75, 75, 0],
      [139, 15, 0, 60, 94, 75, 75, 0],
      [23, 0, 0, 0, 23, 23, 75, 52]
    ])
    expect(notes).toEqual([])
    expect(rows.every(({ limit, maximumLimit, missingLimit }) => !limit && !maximumLimit && !missingLimit)).toBe(true)
  })

  it('takes the penalty of every stage from the elements and never from chaos', () => {
    // Without bonuses, so only the penalty differs.
    const bonuses = { beira: false, garukhan: false, blackjaw: false }
    const expected = { act1: 100, act2: 90, act3: 80, act4: 70, act5: 60, act6: 50, endgame: 40 }
    for (const { id } of RESISTANCE_STAGES) expect(totals(HUNDRED, { stage: id, bonuses }), id).toEqual([expected[id], expected[id], expected[id], 100])
    expect(totals(HUNDRED, { bonuses })).toEqual([40, 40, 40, 100])
  })

  it('reaches the normal maximum with the values of the guides', () => {
    const needed = { act1: 75, act2: 85, act3: 95, act4: 105, act5: 115, act6: 125, endgame: 135 }
    for (const { id } of RESISTANCE_STAGES) {
      const set = ring(`+${needed[id]}% to all Elemental Resistances`)
      const { rows } = report(set, { stage: id, bonuses: { beira: false, garukhan: false, blackjaw: false } })
      expect(rows.slice(0, 3).map(({ total, missing }) => [total, missing]), id).toEqual([[75, 0], [75, 0], [75, 0]])
    }
  })

  it('suggests the bonuses of the acts behind the character until somebody changes them', () => {
    // Cold from act 1, lightning from act 2, fire from act 3.
    const given = { act1: [0, 0, 0], act2: [0, 10, 0], act3: [0, 10, 10], act4: [10, 10, 10], act5: [10, 10, 10], act6: [10, 10, 10], endgame: [10, 10, 10] }
    for (const { id } of RESISTANCE_STAGES) expect(each(report(NOTHING, { stage: id }).rows, ({ bonus }) => bonus), id).toEqual([...given[id], 0])
    expect(each(report(NOTHING, { stage: 'act1', bonuses: { beira: true } }).rows, ({ bonus }) => bonus)).toEqual([0, 10, 0, 0])
    expect(each(report(NOTHING, { bonuses: { beira: false, vorana: true } }).rows, ({ bonus }) => bonus)).toEqual([15, 5, 15, 0])
    // A tattoo with an attribute is no resistance.
    expect(each(report(NOTHING, { trials: { fireTrial: 'attribute', coldTrial: 'resistance' } }).rows, ({ bonus }) => bonus)).toEqual([10, 15, 10, 0])
  })

  it('tells what nobody has entered yet from a zero', () => {
    expect(each(report(NOTHING, { rest: { fire: 0 } }).rows, ({ rest }) => rest)).toEqual([0, undefined, undefined, undefined])
  })

  it('can be far below zero', () => {
    expect(totals(NOTHING)).toEqual([-50, -50, -50, 0])
    expect(row(NOTHING, 'fire')).toMatchObject({ shown: -50, missing: 125 })
  })
})

describe('maximum', () => {
  it('adds the gear and what was entered, never above 90', () => {
    const set = ring('+1% to Maximum Lightning Resistance', '+2% to all Maximum Elemental Resistances', '+3% to Maximum Chaos Resistance')
    expect(each(report(set).rows, ({ maximum }) => maximum)).toEqual([77, 77, 78, 78])
    expect(each(report(set, { maximum: { fire: 5, cold: -3, lightning: 40 } }).rows, ({ maximum }) => maximum)).toEqual([82, 74, 90, 78])
    expect(each(report(ring('+4% to all maximum Resistances')).rows, ({ maximum }) => maximum)).toEqual([79, 79, 79, 79])
  })

  it('caps what is shown there', () => {
    // 200 + 10 - 60 = 150 of at most 76.
    const set = ring('+200% to Lightning Resistance', '+1% to Maximum Lightning Resistance')
    expect(row(set, 'lightning')).toMatchObject({ total: 150, shown: 76, maximum: 76, missing: 0 })
  })
})

describe('special lines', () => {
  const noteOf = (...lines: string[]) => report(ring(...lines)).notes.map(({ kind, resistances, part }) => [kind, resistances.join(), part.text])

  it('leaves the penalty out where an item says so', () => {
    const set = ring('+50% to all Elemental Resistances', 'Fire Resistance is unaffected by Area Penalties')
    const { rows, notes } = report(set)
    expect(each(rows, ({ penalty, total }) => [penalty, total])).toEqual([[0, 60], [60, 0], [60, 0], [0, 0]])
    expect(rows[0]!.freeOfPenalty.map(({ text }) => text)).toEqual(['Fire Resistance is unaffected by Area Penalties'])
    expect(notes).toEqual([])
  })

  it('names fixed values and says that the row does not hold', () => {
    const set = ring('+30% to Chaos Resistance', 'Chaos Resistance is zero')
    expect(report(set)).toMatchObject({ notes: [{ kind: 'fixed', resistances: ['chaos'] }] })
    expect(each(report(set).rows, ({ total, isFixed }) => [total, isFixed])).toEqual([[-50, false], [-50, false], [-50, false], [30, true]])
    expect(noteOf('You have no Elemental Resistances')).toEqual([['fixed', 'fire,cold,lightning', 'You have no Elemental Resistances']])
    expect(noteOf('You have no Lightning Resistance')).toEqual([['fixed', 'lightning', 'You have no Lightning Resistance']])
    expect(noteOf('Your Maximum Resistances are 80%')).toEqual([['fixed', 'fire,cold,lightning,chaos', 'Your Maximum Resistances are 80%']])
  })

  it('names what depends on something and counts nothing of it', () => {
    const conditional: Array<[string, string]> = [
      ['+1% to Maximum Cold Resistance per Blue Support Gem Socketed', 'cold'],
      ['+20% to Fire Resistance while on Low Life', 'fire'],
      ['+10% to Chaos Resistance per Socket filled', 'chaos'],
      ['+4% to all Resistances for each Corrupted Item Equipped (implicit)', 'fire,cold,lightning,chaos'],
      // The lightning mod is what it counts by.
      ['+5% to Fire and Cold Resistances per Equipped Item with a Lightning Resistance Modifier', 'fire,cold'],
      ['Bonded: +10% to Fire Resistance (rune)', 'fire']
    ]
    for (const [text, resistances] of conditional) {
      const set = gearOf({ ring1: uniqueItem('Rings', text) })
      expect(report(set).notes.map(({ kind, resistances }) => [kind, resistances.join()]), text).toEqual([['condition', resistances]])
      expect(totals(set), text).toEqual(totals(NOTHING))
      expect(each(report(set).rows, ({ maximum }) => maximum), text).toEqual([75, 75, 75, 75])
    }
    expect(noteOf('Modifiers to Maximum Block Chance instead apply to Maximum Resistances')).toEqual([['other', 'fire,cold,lightning,chaos', expect.any(String)]])
  })

  it('does not count jewels that change passives, nor charms', () => {
    const jewel = gearOf({ jewels: [uniqueItem('Jewels', 'Notable Passive Skills in Radius also grant +3% to Maximum Fire Resistance')] })
    expect(report(jewel).notes).toMatchObject([{ kind: 'radius', resistances: ['fire'] }])
    const charm = gearOf({ charm1: uniqueItem('Charms', '+15% to Fire Resistance') })
    expect(report(charm).notes).toMatchObject([{ kind: 'flask', resistances: ['fire'] }])
    expect([totals(jewel), totals(charm)]).toEqual([totals(NOTHING), totals(NOTHING)])
  })

  it('stays quiet about resistances of somebody else', () => {
    for (const text of ['Minions have +20% to all Elemental Resistances', 'Enemies in your Presence have no Elemental Resistances', 'Damage Penetrates 10% Fire Resistance', 'Armour is increased by Uncapped Fire Resistance']) {
      expect(noteOf(text), text).toEqual([])
    }
  })

  it('counts or names every line about the own resistances GGG knows', () => {
    const quiet: string[] = []
    const suffix = { i: ' (implicit)', n: ' (enchant)', r: ' (rune)' }
    for (const [statText, stats] of Object.entries(statFile.stats)) {
      const groups = stats.map(stat => stat.split(':')[1]).join('')
      // Relics are no gear.
      if (!/resistance|area penalt/i.test(statText) || groups === 'l') continue
      const kind = groups.includes('e') ? undefined : (['i', 'n', 'r'] as const).find(group => groups.includes(group))
      const set = ring(`${statText.replaceAll('#', '5')}${kind ? suffix[kind] : ''}`)
      const { rows, notes } = report(set)
      expect(sums(set).gaps, statText).toEqual([])
      if (JSON.stringify(rows) === JSON.stringify(report(NOTHING).rows) && !notes.length) quiet.push(statText)
    }
    // Everything that says nothing about the own resistances.
    expect(quiet.filter(text => !/minion|compan|enem|monster|honour|penetrat|uncapped|abyssal wasting|ice crystals|^allies/i.test(text))).toEqual([
      'Convert #% of maximum Life to twice as much Armour per 1% Chaos Resistance above 0%'
    ])
  })
})

describe('wishes', () => {
  const list = STAT_LIST.stats
  const limited = (text: string, min?: number, max?: number) => withRowLimits(statRow(list.find(entry => entry.text === text)!, []), min, max, 100)
  const wish = (place: GearPlace, rows: ReturnType<typeof labelRow>[], set = NOTHING) => putEntry(set, place, createGearWish(gearWishSearch({ ...emptyEditor(), category: 'accessory.ring', rows })))
  const wished = (set: GearSet) => buildResistances(sums(set, 1, true), undefined)

  it('only say how much there is at least', () => {
    const set = wish('ring1', [withRowLimits(labelRow('total', 'fireResistance'), 100, undefined, 100), limited('#% to Maximum Cold Resistance', 2)], gearOf({ belt: uniqueItem('Belts', '+20% to Fire Resistance') }))
    const [fire, cold] = wished(set).rows
    // 100 + 20 + 10 - 60.
    expect(fire).toMatchObject({ gear: 120, total: 70, limit: 'min', missing: 5, missingLimit: 'max' })
    expect(cold).toMatchObject({ maximum: 77, maximumLimit: 'min', missing: 127, missingLimit: 'min' })
  })

  it('say nothing certain with an upper limit alone', () => {
    const set = wish('ring1', [withRowLimits(labelRow('total', 'fireResistance'), undefined, 40, 100)], gearOf({ belt: uniqueItem('Belts', '+20% to Fire Resistance') }))
    expect(wished(set)).toMatchObject({ rows: [{ gear: 20, limit: 'min' }, {}, {}, {}], notes: [{ kind: 'open', resistances: ['fire'] }] })
  })

  it('name a total that is not spread over the elements', () => {
    const set = wish('ring1', [withRowLimits(labelRow('total', 'elementalResistance'), 90, undefined, 100)])
    expect(sums(set, 1, true).gaps).toMatchObject([{ kind: 'sumOnly', label: 'elementalResistance' }])
    expect(wished(set).rows[0]).toMatchObject({ gear: 0 })
  })
})

describe('matching with the game', () => {
  /** Character window of the endgame: fire 72, cold 72, lightning 76% (88%), chaos 23. */
  const WINDOW = { fire: { total: 72, shown: 72 }, cold: { total: 72, shown: 72 }, lightning: { total: 88, shown: 76 }, chaos: { total: 23, shown: 23 } }

  it('finds the rest of a real character', () => {
    // 72 + 60 - 10, 88 + 60 - 10 and chaos without both.
    const character = matchWithGame(sums(NOTHING), undefined, WINDOW)
    expect(character).toEqual({ rest: { fire: 122, cold: 122, lightning: 138, chaos: 23 }, maximum: { lightning: 1 } })
    expect(each(report(NOTHING, character).rows, ({ total, shown, maximum, missing }) => [total, shown, maximum, missing])).toEqual([[72, 72, 75, 3], [72, 72, 75, 3], [88, 76, 76, 0], [23, 23, 75, 52]])
  })

  it('leaves the gear out of the rest', () => {
    // 122 - 103, 122 - 121, 138 - 139, 23 - 23.
    const character = matchWithGame(sums(FULL_GEAR), undefined, WINDOW)!
    expect(character.rest).toEqual({ fire: 19, cold: 1, lightning: -1, chaos: 0 })
    expect(totals(FULL_GEAR, character)).toEqual([72, 72, 88, 23])
  })

  it('stays right when an item changes afterwards', () => {
    const character = matchWithGame(sums(FULL_GEAR), undefined, WINDOW)
    // The quality ring gives 27 to each element and 4 chaos, the other ring 33 fire, 11 cold, 11 lightning and 14 chaos.
    const after = wearEntry(FULL_GEAR, createGearEntry(EXAMPLE_ITEMS.ring), { place: 'ring1' })
    expect(totals(after, character)).toEqual([72 + 6, 72 - 16, 88 - 16, 23 + 10])
  })

  it('gives the same rest again, whatever was entered before', () => {
    const first = matchWithGame(sums(FULL_GEAR), undefined, WINDOW)
    expect(matchWithGame(sums(FULL_GEAR), first, WINDOW)).toEqual(first)
    // Only what was typed in changes.
    expect(matchWithGame(sums(FULL_GEAR), first, { fire: { total: 80 } })!.rest).toEqual({ ...first!.rest, fire: 27 })
  })

  it('follows bonuses and special lines', () => {
    const character: GearCharacter = { stage: 'act4', bonuses: { vorana: true } }
    // 50 - 15 + 30.
    expect(matchWithGame(sums(NOTHING), character, { fire: { total: 50 } })).toEqual({ ...character, rest: { fire: 65 } })
    expect(matchWithGame(sums(ring('Fire Resistance is unaffected by Area Penalties')), undefined, { fire: { total: 50 } })!.rest).toEqual({ fire: 40 })
    // Zero whatever the character has, so nothing can be concluded from it.
    expect(matchWithGame(sums(ring('Chaos Resistance is zero')), undefined, { chaos: { total: 0 } })).toBeUndefined()
  })

  it('takes the maximum only from a value that reached it', () => {
    const set = ring('+1% to all Maximum Elemental Resistances')
    expect(matchWithGame(sums(set), undefined, { fire: { total: 90, shown: 78 }, cold: { total: 60, shown: 60 } })!.maximum).toEqual({ fire: 2 })
    expect(isPossibleReading({ total: 70, shown: 75 })).toBe(false)
    expect(isPossibleReading({ total: 120, shown: 95 })).toBe(false)
    expect(isPossibleReading({ total: NaN })).toBe(false)
    expect(matchWithGame(sums(set), undefined, { fire: { total: 70, shown: 75 } })).toBeUndefined()
  })
})

describe('later stages', () => {
  it('say what is missing then, with the bonuses of today', () => {
    // Act 2: 100 - 10, cold with its bonus. Act 3: 80, endgame: 40 and 50.
    const outlook = resistanceOutlook(sums(HUNDRED), { stage: 'act2' })
    expect(outlook.map(({ stage, short }) => [stage, short.map(({ resistance, missing }) => [resistance, missing])])).toEqual([
      ['act3', []],
      ['endgame', [['fire', 35], ['cold', 25], ['lightning', 35]]]
    ])
    expect(resistanceOutlook(sums(HUNDRED), { stage: 'act6' }).map(({ stage }) => stage)).toEqual(['endgame'])
    expect(resistanceOutlook(sums(HUNDRED))).toEqual([])
  })
})

describe('warning before a swap', () => {
  const drops = (before: GearSet, text: string, place: GearPlace, weaponSet: WeaponSet = 1) => {
    const after = wearEntry(before, createGearEntry(text), { place })
    return swapWarnings(readSwap(before, after, weaponSet, STAT_LIST), after.character).filter(({ kind }) => kind === 'resistance')
  }

  it('names what falls below the maximum', () => {
    // 148 + 10 - 60 = 98 of 75, then 107 + 10 - 60.
    const set = withCharacter(gearOf({ ring1: uniqueItem('Rings', '+41% to Fire Resistance', '+5% to Cold Resistance'), belt: uniqueItem('Belts', '+107% to Fire Resistance') }), { rest: { fire: 0 } })
    expect(drops(set, uniqueItem('Rings', '+30% to Cold Resistance'), 'ring1')).toEqual([
      { kind: 'resistance', resistance: 'fire', from: 75, to: 57, missing: 18, isPartial: false }
    ])
  })

  it('says nothing while the maximum is still reached or a value rises', () => {
    const set = gearOf({ ring1: uniqueItem('Rings', '+20% to Fire Resistance'), belt: uniqueItem('Belts', '+130% to Fire Resistance') })
    expect(drops(set, uniqueItem('Rings', '+5% to Cold Resistance'), 'ring1')).toEqual([])
  })

  it('looks at the other weapon sets, too', () => {
    // A shield in set 1 holds fire at the maximum, set 2 has two swords.
    const set = gearOf({ off1: uniqueItem('Bucklers', '+60% to Fire Resistance'), main2: TWIN_SWORDS.first, ring1: uniqueItem('Rings', '+30% to Fire Resistance'), belt: uniqueItem('Belts', '+100% to Fire Resistance') })
    // Set 1: 190 + 10 - 60 and 160 + 10 - 60, both above 75. Set 2: 80 and 50.
    expect(drops(set, uniqueItem('Rings', '+30% to Cold Resistance'), 'ring1')).toEqual([
      { kind: 'resistance', resistance: 'fire', from: 75, to: 50, missing: 25, isPartial: true, set: 2 }
    ])
    // The shield itself only counts with its own set.
    expect(drops(set, GEAR_ITEMS.castFocus, 'off1').map(({ kind, ...drop }) => ({ kind, set: 'set' in drop ? drop.set : undefined }))).toEqual([])
  })

  it('makes nothing up when the new item is not identified, or a line sets the value', () => {
    const set = gearOf({ ring1: uniqueItem('Rings', '+200% to Fire Resistance') })
    expect(drops(set, `${EXAMPLE_ITEMS.ring.split('{')[0]}Unidentified`, 'ring1')).toEqual([])
    const fixed = gearOf({ ring1: uniqueItem('Rings', '+70% to Chaos Resistance'), belt: uniqueItem('Belts', 'Chaos Resistance is zero') })
    expect(drops(fixed, uniqueItem('Rings', '+5% to Cold Resistance'), 'ring1')).toEqual([])
  })
})
