import { describe, expect, it } from 'vitest'
import { gearStatChanges, readSwap, swapSums } from '~/utils/gearCompare'
import { planGearPaste } from '~/utils/gearPaste'
import { DEFAULT_SHARE_OPTIONS, readSharedSet, sharedGearSet, sharedSetHash } from '~/utils/gearShare'
import { buildGearStats, countedGear, gearStatOf, readGearSet } from '~/utils/gearStats'
import {
  activeGearSet,
  benchEntry,
  buildArmouryExport,
  createGearEntry,
  createGearSet,
  editEntry,
  emptyArmoury,
  findBenched,
  findSameEntry,
  isEditedItem,
  isItemBefore,
  parseArmoury,
  parseArmouryImport,
  putEntry,
  replaceSet,
  revertChange,
  serializeArmoury,
  wearEntry,
  withItemText,
  withOriginalText,
  type GearSet,
  type GearSource,
  type ItemSource
} from '~/utils/gearStore'
import { editorFromItem } from '~/utils/itemEditor'
import { MAX_ITEM_TEXT_LENGTH, parseItemText } from '~/utils/itemText'
import { buildResistances } from '~/utils/resistances'
import { matchItemMods } from '~/utils/tradeStatMatch'
import { gearOf, STAT_LIST } from './gearSets'
import { EXAMPLE_ITEMS } from './itemTexts'

const CHEST = EXAMPLE_ITEMS.chest
const source = (text: string): ItemSource => ({ kind: 'item', text })
/** More fire resistance than the real chest, with a header that says nothing wrong. */
const EDITED = CHEST
  .replace('{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }\n+34(31-35)%', '{ Suffix Modifier — Elemental, Fire, Resistance }\n+45%')
const edited = withItemText(source(CHEST), EDITED)
const withEdited = (set: GearSet) => editEntry(set, set.slots.body!.id, { source: edited })
const WORN = gearOf({ body: CHEST, ring1: EXAMPLE_ITEMS.ring })
const EDITED_SET = withEdited(WORN)
const storeOf = (set: GearSet) => ({ ...emptyArmoury(), activeSet: set.id, sets: [set] })

describe('an edited item', () => {
  it('keeps the real one from the first change on', () => {
    expect(edited).toEqual({ kind: 'item', text: EDITED, original: CHEST })
    const twice = withItemText(edited, EDITED.replace('+45%', '+12%'))
    expect(twice).toMatchObject({ original: CHEST })
    expect(twice.text).toContain('+12% to Fire')
    expect(isEditedItem(twice)).toBe(true)
    expect(isEditedItem(source(CHEST))).toBe(false)
  })

  it('goes back to the real one, and stops being edited', () => {
    expect(withOriginalText(edited)).toEqual(source(CHEST))
    expect(withItemText(edited, CHEST)).toEqual(source(CHEST))
    // The same values by hand, without the header that went with the first change.
    expect(withItemText(edited, EDITED.replace('+45%', '+34%'))).toEqual(source(CHEST))
  })

  it('keeps note and cost when it is reset', () => {
    const noted = editEntry(EDITED_SET, EDITED_SET.slots.body!.id, { note: 'mine', cost: { amount: 2, currency: 'divine' } })
    const reset = editEntry(noted, noted.slots.body!.id, { source: withOriginalText(edited) })
    expect(reset.slots.body).toMatchObject({ source: source(CHEST), note: 'mine', cost: { amount: 2, currency: 'divine' } })
  })

  it('can be undone, also after other changes', () => {
    const [before, after] = [storeOf(WORN), storeOf(EDITED_SET)]
    expect(revertChange(after, before, after)).toEqual(before)
    const noted = replaceSet(after, editEntry(EDITED_SET, EDITED_SET.slots.body!.id, { note: 'later' }))
    expect(activeGearSet(revertChange(noted, before, after)).slots.body).toMatchObject({ source: source(CHEST), note: 'later' })
    const reset = storeOf(editEntry(EDITED_SET, EDITED_SET.slots.body!.id, { source: withOriginalText(edited) }))
    expect(revertChange(reset, after, reset)).toEqual(after)
  })

  it('is stored and exported with the real one', () => {
    const store = storeOf(EDITED_SET)
    expect(parseArmoury(serializeArmoury(store))).toEqual(store)
    expect(parseArmouryImport(buildArmouryExport([EDITED_SET]))!.sets[0]!.slots.body!.source).toEqual(edited)
  })

  it('takes nothing unusable for the real one, but stays marked', () => {
    const read = (given: unknown): GearSource => parseArmoury(JSON.stringify({ sets: [{ slots: { body: { source: given } } }] })).sets[0]!.slots.body!.source
    for (const original of [EXAMPLE_ITEMS.ring, 'nonsense', '', 5, CHEST + 'x'.repeat(MAX_ITEM_TEXT_LENGTH)]) {
      expect(read({ kind: 'item', text: CHEST, original })).toEqual({ kind: 'item', text: CHEST, edited: true })
    }
    expect(read({ kind: 'item', text: CHEST, original: CHEST })).toEqual(source(CHEST))
    for (const flag of ['yes', 1, false, null]) expect(read({ kind: 'item', text: CHEST, edited: flag })).toEqual(source(CHEST))
  })
})

describe('the real item pasted again', () => {
  it('is found where the edited one is', () => {
    expect(findSameEntry(EDITED_SET, source(CHEST))).toMatchObject({ place: 'body', entry: { source: edited } })
    expect(findSameEntry(EDITED_SET, source(EDITED))).toMatchObject({ place: 'body' })
    expect(planGearPaste(EDITED_SET, `${CHEST}\n--------\nNote: ~b/o 5 divine`)).toMatchObject({ kind: 'same', place: 'body' })
    const benched = benchEntry(EDITED_SET, EDITED_SET.slots.body!)
    expect(findBenched(benched, source(CHEST))).toMatchObject({ source: edited })
    const wished = putEntry(createGearSet(), 'body', { ...createGearEntry(CHEST), source: edited }, 'wish')
    expect(findSameEntry(wished, source(CHEST), 'wish')).toMatchObject({ place: 'body' })
  })

  it('is found first where nothing was edited', () => {
    const twins = gearOf({ ring1: EXAMPLE_ITEMS.ring, ring2: EXAMPLE_ITEMS.ring })
    const changed = editEntry(twins, twins.slots.ring1!.id, { source: withItemText(source(EXAMPLE_ITEMS.ring), EXAMPLE_ITEMS.ring.replace('+100(', '+119(')) })
    expect(findSameEntry(changed, source(EXAMPLE_ITEMS.ring))).toMatchObject({ place: 'ring2' })
  })

  it('is told from the edited one', () => {
    expect(isItemBefore(edited, CHEST)).toBe(true)
    expect(isItemBefore(edited, EDITED)).toBe(false)
    expect(isItemBefore(source(CHEST), CHEST)).toBe(false)
  })
})

describe('an edited item in a shared set', () => {
  it('only says that it was edited', async () => {
    const given = sharedGearSet(EDITED_SET, DEFAULT_SHARE_OPTIONS)
    expect(given.slots!.body!.source).toEqual({ kind: 'item', text: EDITED, edited: true })
    expect(given.slots!.ring1!.source).toEqual(source(EXAMPLE_ITEMS.ring))
    expect(JSON.stringify(given)).not.toContain('of the Volcano')
    const packed = await sharedSetHash(given)
    const read = await readSharedSet(packed.ok ? packed.hash : '')
    expect(read.ok && read.set.slots.body!.source).toEqual({ kind: 'item', text: EDITED, edited: true })
  })

  it('stays marked for the one who takes it over, whatever is changed there', () => {
    const given: ItemSource = { kind: 'item', text: EDITED, edited: true }
    const changed = withItemText(given, EDITED.replace('+45%', '+10%'))
    expect(changed).toMatchObject({ original: EDITED, edited: true })
    expect(withOriginalText(changed)).toEqual(given)
    expect(isEditedItem(given)).toBe(true)
  })
})

describe('calculations with an edited item', () => {
  const sums = (set: GearSet) => buildGearStats(countedGear(readGearSet(set, STAT_LIST), 1, false))
  const fire = (set: GearSet) => gearStatOf(sums(set), 'fireResistance')!.values

  it('add up its values', () => {
    // 34 or 45 of the chest, 22 and 11 of the ring.
    expect(fire(WORN)).toEqual([67])
    expect(fire(EDITED_SET)).toEqual([78])
  })

  it('reach the resistances of the character', () => {
    const total = (set: GearSet) => buildResistances(sums(set), undefined).rows.find(({ resistance }) => resistance === 'fire')!.total
    expect(total(EDITED_SET) - total(WORN)).toBe(11)
  })

  it('compare it with another item', () => {
    const after = wearEntry(WORN, { ...createGearEntry(CHEST), source: edited }, { place: 'body' })
    const rows = gearStatChanges(...swapSums(readSwap(WORN, after, 1, STAT_LIST), 'item', 'body'))
    expect(rows.filter(({ delta }) => delta?.values.some(Boolean)).map(({ stat, delta }) => [stat.key, delta!.values])).toEqual(expect.arrayContaining([['elementalResistance', [11]], ['fireResistance', [11]]]))
  })

  it('search with them on GGG Trade', () => {
    const rowsOf = (text: string) => {
      const result = parseItemText(text)
      return result.ok ? editorFromItem(result.item, matchItemMods(result.item, STAT_LIST.index), text).rows : []
    }
    expect(rowsOf(EDITED).find(({ key }) => key === 'total.fireResistance')!.value).toBe(45)
    expect(rowsOf(CHEST).find(({ key }) => key === 'total.fireResistance')!.value).toBe(34)
  })
})
