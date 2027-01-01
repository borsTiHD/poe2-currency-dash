import { describe, expect, it } from 'vitest'
import { planGearPaste } from '~/utils/gearPaste'
import { JEWELS, type GearPlace, type GearSlotId } from '~/utils/gearSlots'
import {
  allEntries,
  benchEntry,
  buildArmouryExport,
  copyGearSet,
  createGearEntry,
  createGearSet,
  createGearWish,
  editEntry,
  findBenched,
  isBenchOverfull,
  MAX_GEAR_BENCH,
  MAX_GEAR_JEWELS,
  parseArmoury,
  parseArmouryImport,
  putEntry,
  removeEntry,
  replaceSet,
  revertChange,
  serializeArmoury,
  wearEntry,
  wishEntry,
  type ArmouryStore,
  type GearEntry,
  type GearSet
} from '~/utils/gearStore'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const own: GearEntry = { ...createGearEntry(GEAR_ITEMS.qualityRing), note: 'from Bob', cost: { amount: 2, currency: 'divine' } }
const other = createGearEntry(EXAMPLE_ITEMS.ring)
const SET: GearSet = { ...putEntry(createGearSet('Endgame', 'a'), 'ring1', own), bench: [other] }
const storeOf = (set: GearSet): ArmouryStore => ({ version: 1, activeSet: set.id, sets: [set] })
const undo = (now: GearSet, before: GearSet, after: GearSet) => revertChange(storeOf(now), storeOf(before), storeOf(after)).sets[0]!

describe('the bench', () => {
  it('takes what has to go, with its note and cost, and gives it back', () => {
    const swapped = wearEntry(SET, other, { place: 'ring1' })
    expect([swapped.slots.ring1, swapped.bench]).toEqual([other, [own]])
    expect(wearEntry(swapped, own, { place: 'ring1' })).toEqual(SET)
    expect(wearEntry(SET, other, { place: 'ring2' })).toMatchObject({ slots: { ring1: own, ring2: other }, bench: [] })
    expect(benchEntry(SET, own)).toMatchObject({ slots: {}, bench: [own, other] })
  })

  it('keeps the place of a jewel, and its wish', () => {
    const [first, second, next] = [GEAR_ITEMS.rareJewel, GEAR_ITEMS.affinityJewel, GEAR_ITEMS.corruptedJewel].map(text => createGearEntry(text)) as [GearEntry, GearEntry, GearEntry]
    const set = { ...createGearSet('', 'a'), jewels: [first, second] }
    expect(wearEntry(set, next, { place: JEWELS, jewel: first.id })).toMatchObject({ jewels: [next, second], bench: [first] })
    expect(wearEntry(set, next, { place: JEWELS })).toMatchObject({ jewels: [first, second, next], bench: [] })
    const wish = createGearWish('#search&class=accessory.ring')
    expect(wearEntry(putEntry(SET, 'ring1', wish), other, { place: 'ring1' }).wishes.ring1).toEqual([wish])
  })

  it('changes and removes entries like any other, and knows an item again', () => {
    expect(editEntry(SET, other.id, { note: 'x' }).bench).toEqual([{ ...other, note: 'x' }])
    expect(removeEntry(SET, other.id).bench).toEqual([])
    expect(findBenched(SET, { kind: 'item', text: `${EXAMPLE_ITEMS.ring}\n--------\nNote: ~b/o 5 divine` })).toBe(other)
    expect(findBenched(SET, own.source)).toBeUndefined()
  })

  it('is stored, copied and saved in a file, only with items somebody can wear', () => {
    expect(parseArmoury(serializeArmoury(storeOf(SET)))).toEqual(storeOf(SET))
    const copy = copyGearSet(SET, 'Copy')
    expect(copy.bench).toMatchObject([{ source: other.source }])
    expect(copy.bench[0]!.id).not.toBe(other.id)
    const waystone = createGearEntry('Item Class: Waystones\nRarity: Normal\nWaystone (Tier 15)\n--------\nItem Level: 80')
    const file = parseArmouryImport(buildArmouryExport([{ ...SET, bench: [other, waystone, createGearEntry('nothing'), createGearWish('#search&class=accessory.ring')] }]))!
    expect(file.sets[0]!.bench).toMatchObject([{ source: other.source }])
    expect(file.skipped).toBe(3)
  })

  it('never loses anything at its limit', () => {
    const full = { ...SET, bench: Array.from({ length: MAX_GEAR_BENCH }, () => createGearEntry(GEAR_ITEMS.rareBelt)) }
    expect(isBenchOverfull(full)).toBe(false)
    expect(isBenchOverfull(wearEntry(full, other, { place: 'ring1' }))).toBe(true)
    // Something from the bench leaves its place there.
    expect(isBenchOverfull(wearEntry(full, full.bench[7]!, { place: 'belt' }))).toBe(false)
    const file = parseArmouryImport(buildArmouryExport([{ ...full, bench: [...full.bench, other] }]))!
    expect([file.sets[0]!.bench.length, file.skipped]).toEqual([MAX_GEAR_BENCH, 1])
    // Undo would need the place that was filled since.
    const removed = removeEntry(full, full.bench[0]!.id)
    const filled = benchEntry(removed, createGearEntry(GEAR_ITEMS.uniqueBelt))
    expect(undo(filled, full, removed)).toEqual(filled)
  })
})

describe('undo of a swap', () => {
  const swapped = wearEntry(SET, other, { place: 'ring1' })

  it('takes back every kind of it', () => {
    const wished = putEntry(SET, 'ring1', createGearEntry(GEAR_ITEMS.qualityRing), 'wish')
    const armed = putEntry(putEntry(SET, 'main1', createGearEntry(TWIN_SWORDS.first)), 'off1', createGearEntry(GEAR_ITEMS.crestShield))
    const swaps: Array<[GearSet, GearSet]> = [
      [SET, swapped],
      [SET, benchEntry(SET, own)],
      [SET, benchEntry(SET, createGearEntry(GEAR_ITEMS.rareBelt))],
      [SET, removeEntry(SET, other.id)],
      [wished, wearEntry(wished, wished.wishes.ring1![0]!, { place: 'ring1' })],
      [armed, wearEntry(armed, createGearEntry(EXAMPLE_ITEMS.sword), { place: 'main1' })]
    ]
    for (const [before, after] of swaps) {
      expect(after).not.toEqual(before)
      expect(undo(after, before, after)).toEqual(before)
    }
  })

  it('keeps a later note of an item that moves back', () => {
    const noted = editEntry(swapped, own.id, { note: 'too weak' })
    expect(undo(noted, SET, swapped).slots.ring1).toEqual({ ...own, note: 'too weak' })
    const priced = wearEntry(SET, { ...other, cost: { amount: 3, currency: 'chaos' } }, { place: 'ring1' })
    expect(undo(editEntry(priced, other.id, { note: 'new' }), SET, priced).bench).toEqual([{ ...other, note: 'new' }])
  })

  it('changes nothing when one of its items was moved on', () => {
    const third = createGearEntry(GEAR_ITEMS.qualityRing.replace('+123', '+130'))
    const again = wearEntry(swapped, third, { place: 'ring1' })
    expect(undo(again, SET, swapped)).toEqual(again)
    const both = wearEntry(swapped, own, { place: 'ring2' })
    expect(undo(both, SET, swapped)).toEqual(both)
  })

  it('never loses or doubles an item, whatever is undone in which order', () => {
    let seed = 7
    const random = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return Math.floor(seed / 2147483648 * max)
    }
    const texts = [GEAR_ITEMS.qualityRing, EXAMPLE_ITEMS.ring, TWIN_SWORDS.first, TWIN_SWORDS.second, GEAR_ITEMS.talisman, GEAR_ITEMS.crestShield, GEAR_ITEMS.rareJewel, GEAR_ITEMS.affinityJewel]
    const placesOf: GearPlace[][] = [['ring1', 'ring2'], ['ring1', 'ring2'], ['main1', 'off1'], ['main1', 'off1'], ['main1'], ['off1'], [JEWELS], [JEWELS]]
    let set = createGearSet('', 'a')
    const added = new Map<string, number>()
    const changes: Array<[GearSet, GearSet]> = []
    let undone = 0
    for (let step = 0; step < 3000; step++) {
      const before = set
      const entries = allEntries(set)
      const action = random(5)
      if (action === 0 && entries.length < 30) {
        const kind = random(texts.length)
        const entry = createGearEntry(texts[kind]!)
        added.set(entry.id, kind)
        set = benchEntry(set, entry)
      } else if (action === 1 && set.bench.length) {
        const entry = set.bench[random(set.bench.length)]!
        const places = placesOf[added.get(entry.id)!]!
        const place = places[random(places.length)]!
        set = wearEntry(set, entry, { place, jewel: place === JEWELS ? set.jewels[random(MAX_GEAR_JEWELS)]?.id : undefined, keepsHands: random(3) === 0 })
      } else if (action === 2 && Object.keys(set.slots).length) {
        const slots = Object.keys(set.slots) as GearSlotId[]
        set = benchEntry(set, set.slots[slots[random(slots.length)]!]!)
      } else if (action === 4 && entries.length) {
        // From the bench, a slot or another wish.
        const entry = entries[random(entries.length)]!
        const [place, other] = placesOf[added.get(entry.id)!]!
        if (place !== JEWELS) set = wishEntry(set, other && random(2) ? other : place!, entry)
      } else if (action === 3 && changes.length) {
        const [from, to] = changes[Math.max(0, changes.length - 1 - random(6))]!
        set = undo(set, from, to)
        if (set !== before && serializeArmoury(storeOf(set)) !== serializeArmoury(storeOf(before))) undone++
        // Undoing that it was added is the only way to lose something.
        const now = new Set(allEntries(set).map(({ id }) => id))
        for (const { id } of entries.filter(entry => !now.has(entry.id))) expect(allEntries(from).some(entry => entry.id === id)).toBe(false)
        changes.length = Math.max(0, changes.length - random(2))
      }
      const ids = allEntries(set).map(({ id }) => id)
      expect(new Set(ids).size).toBe(ids.length)
      if (action !== 3) {
        expect(ids).toEqual(expect.arrayContaining(entries.map(({ id }) => id)))
        changes.push([before, set])
      }
    }
    expect(undone).toBeGreaterThan(100)
  })
})

describe('pasting next to a jewel', () => {
  it('compares with the one that was clicked, also when there is no room for more', () => {
    const jewel = createGearEntry(GEAR_ITEMS.rareJewel)
    const set = { ...createGearSet(), jewels: [jewel] }
    expect(planGearPaste(set, GEAR_ITEMS.affinityJewel)).toMatchObject({ kind: 'put', place: JEWELS })
    expect(planGearPaste(set, GEAR_ITEMS.affinityJewel, { jewel: jewel.id })).toMatchObject({ kind: 'compare', place: JEWELS, jewel: jewel.id })
    expect(planGearPaste(set, GEAR_ITEMS.qualityRing, { jewel: jewel.id })).toMatchObject({ kind: 'put', place: 'ring1' })
    const full = { ...set, jewels: [jewel, ...Array.from({ length: MAX_GEAR_JEWELS - 1 }, () => createGearEntry('x'))] }
    expect(planGearPaste(full, GEAR_ITEMS.affinityJewel, { jewel: jewel.id })).toMatchObject({ kind: 'compare', jewel: jewel.id })
  })

  it('leaves the store alone when nothing can be undone', () => {
    const store = storeOf(SET)
    const moved = replaceSet(store, benchEntry(SET, own))
    const back = replaceSet(moved, wearEntry(moved.sets[0]!, moved.sets[0]!.bench[0]!, { place: 'ring2' }))
    expect(revertChange(back, store, moved)).toEqual(back)
  })
})
