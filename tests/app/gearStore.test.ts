import { describe, expect, it } from 'vitest'
import {
  activeGearSet,
  addSets,
  buildArmouryExport,
  copyGearSet,
  createGearEntry,
  createGearSet,
  deleteSet,
  editEntry,
  emptyArmoury,
  findSameEntry,
  freeSetName,
  gearNotices,
  isFormerVersion,
  MAX_GEAR_JEWELS,
  MAX_GEAR_NAME_LENGTH,
  MAX_GEAR_NOTE_LENGTH,
  MAX_GEAR_SETS,
  parseArmoury,
  parseArmouryImport,
  putEntry,
  removeEntry,
  replaceSet,
  revertChange,
  serializeArmoury,
  wornEntries,
  type ArmouryStore,
  type GearSet
} from '~/utils/gearStore'
import type { GearPlace } from '~/utils/gearSlots'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const entry = createGearEntry
const wear = (items: Array<[GearPlace, string]>, set = createGearSet()): GearSet => items.reduce((next, [place, text]) => putEntry(next, place, entry(text)), set)
const findSameItem = (set: GearSet, text: string) => findSameEntry(set, { kind: 'item', text })
const storeOf = (...sets: GearSet[]): ArmouryStore => ({ version: 1, activeSet: sets[0]!.id, sets })
const place = (store: ArmouryStore, at: GearPlace, text: string) => replaceSet(store, putEntry(activeGearSet(store), at, entry(text)))
const textOf = (set: GearSet, slot: keyof GearSet['slots']) => {
  const source = set.slots[slot]?.source
  return source?.kind === 'item' ? source.text : undefined
}

const FULL = wear([
  ['helmet', EXAMPLE_ITEMS.helmet], ['ring1', GEAR_ITEMS.qualityRing], ['main2', GEAR_ITEMS.talisman],
  ['jewels', GEAR_ITEMS.rareJewel], ['jewels', GEAR_ITEMS.affinityJewel]
])

describe('stored armoury', () => {
  it('starts with one set, the same on the server and in the browser', () => {
    expect(parseArmoury(null)).toEqual(emptyArmoury())
    expect(emptyArmoury()).toEqual(emptyArmoury())
    expect(emptyArmoury().sets).toHaveLength(1)
  })

  it('gives back everything it stored, also alternatives and wishes', () => {
    const set: GearSet = {
      ...editEntry(FULL, FULL.slots.ring1!.id, { note: 'from Bob', cost: { amount: 1.5, currency: 'divine' } }),
      name: 'Endgame',
      weaponSet: 3,
      bench: [{ id: 'b', source: { kind: 'item', text: GEAR_ITEMS.rareBelt, original: GEAR_ITEMS.normalBelt }, addedAt: 5 }]
    }
    set.wishes.gloves = [{ id: 'w', source: { kind: 'wish', search: '#search&class=armour.gloves' }, addedAt: 6 }]
    set.wishes.helmet = [{ id: 'i', source: { kind: 'item', text: EXAMPLE_ITEMS.helmet }, addedAt: 7 }]
    const store = { ...storeOf(createGearSet('Levelling'), set), activeSet: set.id }
    expect(parseArmoury(serializeArmoury(store))).toEqual(store)
  })

  it('keeps up to six charms', () => {
    const charms = ['charm1', 'charm2', 'charm3', 'charm4', 'charm5', 'charm6'] as const
    const set = wear(charms.map(slot => [slot, EXAMPLE_ITEMS.charm]))
    expect(parseArmoury(serializeArmoury(storeOf(set)))).toEqual(storeOf(set))
    expect(Object.keys(parseArmouryImport(buildArmouryExport([set]))!.sets[0]!.slots)).toEqual(charms)
    const added = putEntry(FULL, 'charm6', entry(EXAMPLE_ITEMS.charm))
    expect(revertChange(storeOf(added), storeOf(FULL), storeOf(added))).toEqual(storeOf(FULL))
  })

  it('survives broken and foreign data', () => {
    for (const raw of ['', 'x', 'null', '[]', '{}', '{"sets":5}', '{"sets":[]}', '{"sets":[null,3,"a"]}']) expect(parseArmoury(raw), raw).toEqual(emptyArmoury())
    const ok = { id: 'a', source: { kind: 'item', text: 'text' }, addedAt: 1 }
    const store = parseArmoury(JSON.stringify({
      version: 9,
      activeSet: 'missing',
      sets: [{
        id: 7,
        name: '  My\n set ',
        weaponSet: 4,
        slots: { helmet: ok, ring9: ok, __proto__: ok, belt: { ...ok, source: { kind: 'item', text: 5 } }, body: null, boots: { ...ok, source: { kind: 'other', text: 'x' } }, gloves: { ...ok, id: 'g', addedAt: 'x', note: 5, cost: { amount: -1, currency: 'divine' } } },
        jewels: 'x',
        bench: [ok, { ...ok, id: 'c', note: ` ${'n'.repeat(2000)}`, cost: { amount: 2, currency: '<b>' } }, { ...ok, source: { kind: 'item', text: 'y'.repeat(20_000) } }]
      }]
    }))
    const [set] = store.sets
    expect(store).toMatchObject({ version: 1, activeSet: set!.id })
    expect(set).toMatchObject({ name: 'My set', weaponSet: 1, jewels: [] })
    expect(Object.keys(set!.slots).sort()).toEqual(['gloves', 'helmet'])
    expect(set!.slots.gloves).toEqual({ id: 'g', source: ok.source, addedAt: 0 })
    expect(set!.bench).toHaveLength(2)
    // The id was taken by the helmet.
    expect(set!.bench[0]!.id).not.toBe('a')
    expect(set!.bench[1]).toMatchObject({ id: 'c', note: 'n'.repeat(MAX_GEAR_NOTE_LENGTH) })
    expect(set!.bench[1]!.cost).toBeUndefined()
  })

  it('limits number and length', () => {
    const jewel = { id: '', source: { kind: 'item', text: 'x' }, addedAt: 1 }
    const sets = Array.from({ length: MAX_GEAR_SETS + 5 }, () => ({ name: 'n'.repeat(500), jewels: Array.from({ length: 100 }, () => jewel) }))
    const store = parseArmoury(JSON.stringify({ sets }))
    expect(store.sets).toHaveLength(MAX_GEAR_SETS)
    expect(store.sets[0]!.name).toHaveLength(MAX_GEAR_NAME_LENGTH)
    expect(store.sets[0]!.jewels).toHaveLength(MAX_GEAR_JEWELS)
    expect(new Set(store.sets[0]!.jewels.map(({ id }) => id)).size).toBe(MAX_GEAR_JEWELS)
    expect(addSets(store, [createGearSet()])).toBe(store)
  })
})

describe('gear set', () => {
  it('puts items on, replaces and removes them', () => {
    const replaced = putEntry(FULL, 'ring1', entry(EXAMPLE_ITEMS.ring))
    expect(textOf(replaced, 'ring1')).toBe(EXAMPLE_ITEMS.ring)
    expect(textOf(FULL, 'ring1')).toBe(GEAR_ITEMS.qualityRing)
    expect(wornEntries(FULL).map(worn => worn.place)).toEqual(['main2', 'helmet', 'ring1', 'jewels', 'jewels'])
    const without = removeEntry(removeEntry(FULL, FULL.slots.helmet!.id), FULL.jewels[0]!.id)
    expect(wornEntries(without).map(worn => worn.place)).toEqual(['main2', 'ring1', 'jewels'])
  })

  it('finds the same item again, whatever its price, charges and unmet requirements are', () => {
    expect(findSameItem(FULL, `${GEAR_ITEMS.qualityRing.replaceAll('\n', '\r\n')}\r\n--------\r\nNote: ~b/o 5 divine`)?.place).toBe('ring1')
    expect(findSameItem(FULL, GEAR_ITEMS.talisman)?.place).toBe('main2')
    expect(findSameItem(FULL, GEAR_ITEMS.affinityJewel)?.place).toBe('jewels')
    expect(findSameItem(FULL, EXAMPLE_ITEMS.ring)).toBeUndefined()
    expect(findSameItem(FULL, GEAR_ITEMS.qualityRing.replace('+123', '+124'))).toBeUndefined()
    const flask = wear([['lifeFlask', GEAR_ITEMS.normalLifeFlask]])
    expect(findSameItem(flask, GEAR_ITEMS.normalLifeFlask.replace('has 75', 'has 12'))?.place).toBe('lifeFlask')
  })

  it('sets and clears note and cost', () => {
    const { id } = FULL.jewels[1]!
    const edited = editEntry(FULL, id, { note: 'x', cost: { amount: 1, currency: 'aug' } })
    expect(edited.jewels[1]).toMatchObject({ note: 'x', cost: { amount: 1, currency: 'aug' } })
    expect(editEntry(edited, id, { note: undefined }).jewels[1]).toEqual({ ...FULL.jewels[1], cost: { amount: 1, currency: 'aug' } })
  })
})

describe('an item that changed in the game', () => {
  const source = (text: string) => createGearEntry(text).source
  const isFormer = (before: string, now: string) => isFormerVersion(source(before), source(now))

  it('is known in spite of runes, quality and corruption', () => {
    const { boots } = EXAMPLE_ITEMS
    const rune = boots.replace(/Drop Blood Ground.*\n.*\(rune\)/, '+12% to Fire Resistance (rune)')
    expect(rune).not.toBe(boots)
    expect(isFormer(boots, rune)).toBe(true)
    expect(isFormer(boots.replace('\n--------\nCorrupted', '').replace('+20%', '+5%').replace('Evasion Rating: 416', 'Evasion Rating: 380'), boots)).toBe(true)
    // A crafted rare one keeps its name.
    expect(isFormer(boots, boots.replace('+6(6-10)% to Lightning', '+9(6-10)% to Lightning'))).toBe(true)
    const belt = GEAR_ITEMS.uniqueBelt
    expect(isFormer(belt, `${belt}\n--------\nCorrupted`)).toBe(true)
    expect(isFormer(GEAR_ITEMS.magicLifeFlask, GEAR_ITEMS.magicLifeFlask.replace('+20%', '+10%'))).toBe(true)
  })

  it('is not mixed up with another one, or with itself', () => {
    const { boots } = EXAMPLE_ITEMS
    expect(isFormer(boots, boots)).toBe(false)
    expect(isFormer(boots, `${boots}\n--------\nNote: ~price 1 divine`)).toBe(false)
    expect(isFormer(boots, boots.replace('Armageddon Hoof', 'Doom Hoof'))).toBe(false)
    expect(isFormer(boots, boots.replace('Item Level: 82', 'Item Level: 81'))).toBe(false)
    expect(isFormer(TWIN_SWORDS.first, TWIN_SWORDS.second)).toBe(false)
    expect(isFormer(GEAR_ITEMS.uniqueBelt, GEAR_ITEMS.uniqueBelt.replace('+92(80-100)', '+93(80-100)'))).toBe(false)
    expect(isFormer(GEAR_ITEMS.normalBelt, GEAR_ITEMS.normalBelt.replace(/Item Level: .*/, '$&\n--------\nCorrupted'))).toBe(false)
  })
})

describe('list of sets', () => {
  it('adds, copies and deletes sets', () => {
    const copy = copyGearSet(FULL, 'Copy')
    expect(wornEntries(copy).map(worn => [worn.place, worn.entry.source])).toEqual(wornEntries(FULL).map(worn => [worn.place, worn.entry.source]))
    expect(copy.slots.helmet!.id).not.toBe(FULL.slots.helmet!.id)
    const store = addSets(storeOf(FULL), [copy])
    expect(store.activeSet).toBe(copy.id)
    expect(deleteSet(store, copy.id)).toMatchObject({ activeSet: FULL.id, sets: [FULL] })
    expect(deleteSet(store, FULL.id)).toMatchObject({ activeSet: copy.id, sets: [copy] })
    expect(deleteSet(store, 'x')).toBe(store)
    const empty = deleteSet(storeOf(FULL), FULL.id)
    expect(empty.sets).toHaveLength(1)
    expect(wornEntries(activeGearSet(empty))).toEqual([])
  })

  it('numbers names that are taken', () => {
    expect(freeSetName(' Endgame ', [])).toBe('Endgame')
    expect(freeSetName('Endgame', ['Endgame', 'Endgame (2)'])).toBe('Endgame (3)')
    const long = 'n'.repeat(MAX_GEAR_NAME_LENGTH)
    expect(freeSetName(long, [long]).length).toBeLessThanOrEqual(MAX_GEAR_NAME_LENGTH)
    expect(freeSetName('', [''])).toBe('')
  })
})

describe('undo', () => {
  const start = storeOf(FULL)

  it('takes back a single change', () => {
    const changes: ArmouryStore[] = [
      place(start, 'belt', GEAR_ITEMS.rareBelt),
      place(start, 'ring1', EXAMPLE_ITEMS.ring),
      place(start, 'jewels', GEAR_ITEMS.corruptedJewel),
      replaceSet(start, removeEntry(FULL, FULL.slots.helmet!.id)),
      replaceSet(start, removeEntry(FULL, FULL.jewels[0]!.id)),
      replaceSet(start, editEntry(FULL, FULL.slots.ring1!.id, { note: 'x' })),
      replaceSet(start, { ...FULL, name: 'New' }),
      addSets(start, [createGearSet('Other')]),
      deleteSet(start, FULL.id)
    ]
    for (const after of changes) {
      expect(serializeArmoury(after)).not.toBe(serializeArmoury(start))
      // An emptied list got a new empty set, which goes again.
      expect(revertChange(after, start, after)).toEqual(start)
    }
  })

  it('keeps what happened since', () => {
    const first = place(start, 'belt', GEAR_ITEMS.rareBelt)
    const second = place(first, 'ring2', EXAMPLE_ITEMS.ring)
    const third = place(second, 'jewels', GEAR_ITEMS.corruptedJewel)
    const undone = activeGearSet(revertChange(third, start, first))
    expect(undone.slots.belt).toBeUndefined()
    expect(textOf(undone, 'ring2')).toBe(EXAMPLE_ITEMS.ring)
    expect(undone.jewels).toHaveLength(3)
    const { id } = FULL.slots.ring1!
    const noted = replaceSet(start, editEntry(FULL, id, { note: 'x' }))
    const priced = replaceSet(noted, editEntry(activeGearSet(noted), id, { cost: { amount: 1, currency: 'aug' } }))
    const { note, cost } = activeGearSet(revertChange(priced, start, noted)).slots.ring1!
    expect([note, cost]).toEqual([undefined, { amount: 1, currency: 'aug' }])
  })

  it('never removes an item that came into the place later', () => {
    const removed = replaceSet(start, removeEntry(FULL, FULL.slots.helmet!.id))
    const other = place(removed, 'helmet', 'another helmet')
    expect(revertChange(other, start, removed)).toEqual(other)
    const added = addSets(start, [createGearSet('Other')])
    const filled = place(added, 'belt', GEAR_ITEMS.rareBelt)
    expect(revertChange(filled, start, added).sets).toEqual(filled.sets)
  })
})

describe('export and import', () => {
  it('reads its own file as sets with new ids', () => {
    const set = { ...editEntry(FULL, FULL.slots.ring1!.id, { note: 'mine', cost: { amount: 2, currency: 'chaos' } }), name: 'Endgame' }
    const result = parseArmouryImport(buildArmouryExport([set, createGearSet('Empty')]))!
    expect(result.skipped).toBe(0)
    expect(result.sets.map(({ name }) => name)).toEqual(['Endgame', 'Empty'])
    expect(result.sets[0]!.id).not.toBe(set.id)
    expect(wornEntries(result.sets[0]!).map(({ place, entry: { id: _, ...rest } }) => [place, rest])).toEqual(wornEntries(set).map(({ place, entry: { id: _, ...rest } }) => [place, rest]))
  })

  it('refuses other files and leaves out what cannot be worn', () => {
    for (const text of ['', 'x', '[]', '{}', '{"format":"poe2-currency-dash.portfolio","sets":[{}]}', '{"format":"poe2-currency-dash.armoury","sets":[]}']) expect(parseArmouryImport(text), text).toBeNull()
    const wrong = wear([['helmet', GEAR_ITEMS.rareBelt], ['off1', GEAR_ITEMS.talisman], ['jewels', GEAR_ITEMS.qualityRing], ['ring1', 'no item'], ['ring2', GEAR_ITEMS.qualityRing]])
    const result = parseArmouryImport(buildArmouryExport([wrong]))!
    expect(wornEntries(result.sets[0]!).map(worn => worn.place)).toEqual(['ring2'])
    expect(result.skipped).toBe(4)
  })
})

describe('notices', () => {
  it('names a quiver without a bow in every weapon set', () => {
    const bow = 'Item Class: Bows\nRarity: Normal\nWarmonger Bow\n--------\nItem Level: 80'
    expect(gearNotices(wear([['off2', GEAR_ITEMS.rareQuiver], ['main1', bow]]))).toEqual([{ kind: 'quiverWithoutBow', slot: 'off2', set: 2 }])
    expect(gearNotices(wear([['off2', GEAR_ITEMS.rareQuiver], ['main2', bow], ['off1', GEAR_ITEMS.crestShield]]))).toEqual([])
    expect(gearNotices(wear([['off1', GEAR_ITEMS.rareQuiver], ['main1', GEAR_ITEMS.talisman]]))).toHaveLength(1)
  })

  it('says nothing about the number of charms, because the belt is not the only source of their slots', () => {
    expect(gearNotices(wear([['charm1', EXAMPLE_ITEMS.charm], ['charm3', EXAMPLE_ITEMS.charm], ['belt', GEAR_ITEMS.rareBelt]]))).toEqual([])
  })

  it('finds limited jewels that are there twice, whatever their values are', () => {
    const set = wear([['jewels', GEAR_ITEMS.affinityJewel], ['jewels', EXAMPLE_ITEMS.jewel], ['jewels', GEAR_ITEMS.corruptedJewel], ['jewels', GEAR_ITEMS.rareJewel], ['jewels', GEAR_ITEMS.rareJewel]])
    expect(gearNotices(set)).toEqual([{ kind: 'jewelLimit', entryIds: [set.jewels[0]!.id, set.jewels[1]!.id], name: 'Pale Sovereign\'s Demand', count: 2, limit: 1 }])
  })
})
