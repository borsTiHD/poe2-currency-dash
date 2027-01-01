import { describe, expect, it, vi } from 'vitest'
import { planGearPaste } from '~/utils/gearPaste'
import {
  buildArmouryExport,
  copyGearSet,
  createGearEntry,
  createGearSet,
  createGearWish,
  editEntry,
  gearNotices,
  parseArmoury,
  parseArmouryImport,
  placedEntries,
  putEntry,
  removeEntry,
  replaceSet,
  revertChange,
  rivalEntry,
  serializeArmoury,
  wearEntry,
  type ArmouryStore,
  type GearEntry,
  type GearSet
} from '~/utils/gearStore'
import { GEAR_ITEMS } from './gearTexts'

/** The page shows one wish per slot, the data is ready for more. */
vi.mock('~/utils/gearSlots', async importOriginal => ({ ...await importOriginal<typeof import('~/utils/gearSlots')>(), MAX_GEAR_WISHES: 3 }))

const own = createGearEntry(GEAR_ITEMS.normalBelt)
const offer = { ...createGearEntry(GEAR_ITEMS.uniqueBelt), note: 'seen' }
const other = createGearEntry(GEAR_ITEMS.rareBelt)
const search = createGearWish('#search&class=accessory.belt')
const wishing = (...wishes: GearEntry[]): GearSet => wishes.reduce((set, wish) => putEntry(set, 'belt', wish, 'wish'), putEntry(createGearSet('', 'a'), 'belt', own))
const storeOf = (set: GearSet): ArmouryStore => ({ version: 1, activeSet: set.id, sets: [set] })
const set = wishing(offer, search, other)

describe('several wishes of a slot', () => {
  it('stand next to each other until there is no room', () => {
    expect([set.slots.belt, set.wishes.belt]).toEqual([own, [offer, search, other]])
    expect(placedEntries(set)).toHaveLength(4)
    expect(rivalEntry(wishing(offer, search), 'belt', 'wish')).toBeUndefined()
    expect(planGearPaste(wishing(offer), GEAR_ITEMS.rareBelt, 'belt', 'wish')).toMatchObject({ kind: 'put', place: 'belt', role: 'wish' })
    // What the comparison names is what goes.
    const next = createGearWish('#search&class=accessory.belt&rarity=rare')
    expect(rivalEntry(set, 'belt', 'wish')).toBe(offer)
    expect(putEntry(set, 'belt', next, 'wish').wishes.belt).toEqual([search, other, next])
  })

  it('survive storing, files and copies', () => {
    expect(parseArmoury(serializeArmoury(storeOf(set)))).toEqual(storeOf(set))
    const sources = [offer, search, other].map(({ source }) => source)
    const file = parseArmouryImport(buildArmouryExport([set]))!
    expect(file.skipped).toBe(0)
    for (const copied of [file.sets[0]!, copyGearSet(set, 'copy')]) {
      expect(copied.wishes.belt!.map(({ source }) => source)).toEqual(sources)
      expect(new Set([...copied.wishes.belt!, ...set.wishes.belt!].map(({ id }) => id)).size).toBe(6)
    }
    // A wish from the time when it took the place of the item joins the others.
    const old = { ...storeOf(set), sets: [{ ...set, slots: { belt: search }, wishes: { belt: [offer] } }] }
    expect(parseArmoury(JSON.stringify(old)).sets[0]).toMatchObject({ slots: {}, wishes: { belt: [offer, search] } })
  })

  it('are changed, removed and put on one by one', () => {
    expect(editEntry(set, search.id, { note: 'guide' }).wishes.belt).toEqual([offer, { ...search, note: 'guide' }, other])
    expect(removeEntry(set, search.id).wishes.belt).toEqual([offer, other])
    const worn = wearEntry(set, other, { place: 'belt' })
    expect([worn.slots.belt, worn.wishes.belt, worn.bench]).toEqual([other, [offer, search], [own]])
  })

  it('come back to their place with undo, and later ones stay', () => {
    const before = storeOf(set)
    for (const changed of [removeEntry(set, search.id), wearEntry(set, other, { place: 'belt' }), editEntry(set, offer.id, { note: undefined })]) {
      expect(revertChange(storeOf(changed), before, storeOf(changed))).toEqual(before)
    }
    const removed = replaceSet(before, removeEntry(set, offer.id))
    const next = createGearWish('#search&class=accessory.belt&rarity=rare')
    const filled = replaceSet(removed, putEntry(removed.sets[0]!, 'belt', next, 'wish'))
    expect(revertChange(filled, before, removed)).toEqual(filled)
  })

  it('can name the missing bow in any of them', () => {
    const quiver = putEntry(createGearSet(), 'off1', createGearEntry(GEAR_ITEMS.rareQuiver))
    const sword = putEntry(quiver, 'main1', createGearWish('#search&class=weapon.onesword'))
    expect(gearNotices(sword)).toMatchObject([{ kind: 'quiverWithoutBow' }])
    expect(gearNotices(putEntry(sword, 'main1', createGearWish('#search&class=weapon.bow')))).toEqual([])
  })
})
