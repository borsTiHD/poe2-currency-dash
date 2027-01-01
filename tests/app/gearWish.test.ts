import { describe, expect, it } from 'vitest'
import artFile from '~~/shared/data/itemArt.json'
import statFile from '~~/shared/data/tradeStats.json'
import { MAX_TRADE_STATS } from '~~/shared/utils/tradeQuery'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import { gearSourceOf, newGearWish, planGear, planGearPaste } from '~/utils/gearPaste'
import type { GearPlace } from '~/utils/gearSlots'
import {
  buildArmouryExport,
  copyGearSet,
  createGearEntry,
  createGearSet,
  createGearWish,
  editEntry,
  fitsGearPlace,
  gearNotices,
  MAX_GEAR_JEWELS,
  parseArmoury,
  parseArmouryImport,
  putEntry,
  replaceSet,
  revertChange,
  serializeArmoury,
  wornEntries,
  type ArmouryStore,
  type GearEntry,
  type GearSet
} from '~/utils/gearStore'
import { gearWishSearch, MAX_GEAR_SEARCH_LENGTH, readGearWish, withClassOfBase } from '~/utils/gearWish'
import { gearKindOf, itemClassOfArt } from '~/utils/itemClasses'
import { buildEditorQuery, editorFromItem, emptyEditor, LABEL_ROWS, labelRow, statRow, withRowLimits, type ItemEditorState } from '~/utils/itemEditor'
import { buildItemPreview, previewSections, withLimits } from '~/utils/itemPreview'
import { parseItemText } from '~/utils/itemText'
import { priceCheckSearch } from '~/utils/priceCheck'
import { editorFromTradeQuery, leftOutOf, readTradeLink } from '~/utils/tradeLinkImport'
import { listTradeStats, matchItemMods } from '~/utils/tradeStatMatch'
import { buildTradeLink } from '~/utils/tradeLink'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const list = { index: buildTradeStatIndex(statFile), stats: listTradeStats(statFile) }
const search = (changes: Partial<ItemEditorState>): ItemEditorState => ({ ...emptyEditor(), ...changes })
const life = { ...labelRow('total', 'life'), min: 80 }
const HELMET = search({ category: 'armour.helmet', rarity: 'rare', rows: [life] })
const SWORD = search({ category: 'weapon.onesword' })
const ANYTHING = search({ rows: [life] })

const wishEntry = (state: ItemEditorState) => createGearWish(gearWishSearch(state))
const wear = (...entries: Array<[GearPlace, GearEntry]>): GearSet => entries.reduce((set, [place, entry]) => putEntry(set, place, entry), createGearSet())
const storeOf = (set: GearSet): ArmouryStore => ({ version: 1, activeSet: set.id, sets: [set] })
const plan = (set: GearSet, state: ItemEditorState, picked?: Parameters<typeof planGear>[2]) => planGear(set, newGearWish(state), picked)
const classOfBase = (baseType: string) => itemClassOfArt((artFile.bases as Record<string, string>)[baseType] ?? '')

describe('slot of a wish', () => {
  it('comes from the item class, like for an item', () => {
    const set = wear(['ring1', createGearEntry(EXAMPLE_ITEMS.ring)], ['main1', createGearEntry(TWIN_SWORDS.first)])
    expect(plan(set, HELMET)).toMatchObject({ kind: 'put', place: 'helmet', gear: { kind: 'wish' } })
    expect(plan(set, search({ category: 'accessory.ring' }))).toMatchObject({ kind: 'put', place: 'ring2' })
    expect(plan(set, search({ category: 'jewel' }))).toMatchObject({ kind: 'put', place: 'jewels' })
    expect(plan(set, search({ category: 'armour.focus' }), 'off3')).toMatchObject({ kind: 'put', place: 'off3' })
    expect(plan(set, SWORD)).toMatchObject({ kind: 'put', place: 'off1' })
    expect(plan(set, search({ category: 'map.waystone' }))).toEqual({ kind: 'problem', problem: 'notGear', itemClass: 'Waystones' })
    expect(plan(set, emptyEditor())).toEqual({ kind: 'problem', problem: 'emptySearch' })
    // The clicked slot does not fit.
    expect(plan(set, HELMET, 'boots')).toMatchObject({ kind: 'put', place: 'helmet' })
  })

  it('without a class is the clicked one, else the visitor is asked', () => {
    const set = wear(['gloves', createGearEntry(EXAMPLE_ITEMS.gloves)])
    expect(plan(set, ANYTHING, 'amulet')).toMatchObject({ kind: 'put', place: 'amulet' })
    expect(plan(set, ANYTHING, 'gloves')).toMatchObject({ kind: 'compare', slot: 'gloves' })
    const asked = plan(set, ANYTHING)
    if (asked.kind !== 'ask') throw new Error(asked.kind)
    expect(asked.options).toEqual(['main1', 'off1', 'helmet', 'body', 'gloves', 'boots', 'belt', 'amulet', 'ring1', 'ring2', 'lifeFlask', 'manaFlask', 'charm1', 'charm2', 'charm3', 'jewels'])
    const full = { ...set, jewels: Array.from({ length: MAX_GEAR_JEWELS }, () => createGearEntry('x')) }
    expect(plan(full, ANYTHING)).toMatchObject({ kind: 'ask', options: asked.options.filter(place => place !== 'jewels') })
  })

  it('asks before anything is replaced, in both directions', () => {
    const set = wear(['helmet', createGearEntry(EXAMPLE_ITEMS.helmet)], ['gloves', wishEntry(search({ category: 'armour.gloves' }))], ['main1', wishEntry(SWORD)])
    expect(plan(set, HELMET)).toMatchObject({ kind: 'compare', slot: 'helmet' })
    expect(planGearPaste(set, EXAMPLE_ITEMS.gloves)).toMatchObject({ kind: 'compare', slot: 'gloves' })
    // It can be the wished sword, so it does not just join it.
    expect(planGearPaste(set, TWIN_SWORDS.first)).toMatchObject({ kind: 'compare', slot: 'main1' })
    expect(plan(set, search({ category: 'weapon.onesword', rows: [life] }))).toMatchObject({ kind: 'put', place: 'off1' })
  })

  it('finds the same wish again', () => {
    const ring = search({ category: 'accessory.ring', rows: [life] })
    const set = wear(['ring1', wishEntry(ring)], ['belt', wishEntry(ANYTHING)])
    expect(plan(set, ring)).toMatchObject({ kind: 'same', place: 'ring1', entryId: set.slots.ring1!.id, free: 'ring2' })
    expect(plan(set, ring, 'ring2')).toMatchObject({ kind: 'put', place: 'ring2' })
    expect(plan(set, ANYTHING)).toMatchObject({ kind: 'same', place: 'belt' })
    expect(plan(set, ANYTHING, 'boots')).toMatchObject({ kind: 'put', place: 'boots' })
  })
})

describe('item class of a base type', () => {
  it('is known for every base type that is worn', () => {
    const unknown = Object.entries(artFile.bases).filter(([, path]) => !itemClassOfArt(path)).map(([name]) => name)
    expect(unknown).toEqual(['Golden Flame'])
    // No class is right by chance only: nearly all of these names say what they are.
    const named = { 'Crest Shields': / Crest Shield$/, 'Tower Shields': / Tower Shield$/, 'Targes': / Targe$/, 'Bucklers': / Buckler$/, 'Life Flasks': /Life Flask$/, 'Quarterstaves': / Quarterstaff$/, 'Crossbows': / Crossbow$/, 'Talismans': / Talisman$/ }
    for (const [itemClass, pattern] of Object.entries(named)) {
      const names = Object.keys(artFile.bases).filter(name => classOfBase(name) === itemClass)
      expect(names.filter(name => pattern.test(name)).length / names.length, itemClass).toBeGreaterThan(0.9)
    }
  })

  it('is the same as in the item texts', () => {
    for (const [name, text] of Object.entries({ ...GEAR_ITEMS, ...EXAMPLE_ITEMS })) {
      const result = parseItemText(text)
      if (!result.ok || !result.item.baseType) continue
      expect(gearKindOf(classOfBase(result.item.baseType) ?? ''), name).toBe(gearKindOf(result.item.itemClass))
    }
  })

  it('completes a search without changing what it finds', () => {
    const unique = search({ name: 'Headhunter', baseType: 'Heavy Belt', rarity: 'unique' })
    const completed = withClassOfBase(unique, classOfBase)
    expect(completed.category).toBe('accessory.belt')
    expect(buildEditorQuery(completed)).toEqual(buildEditorQuery(unique))
    expect(plan(createGearSet(), completed)).toMatchObject({ kind: 'put', place: 'belt' })
    const typo = search({ baseType: 'Heavy Bel', category: 'accessory.belt' })
    expect(withClassOfBase(typo, classOfBase)).toBe(typo)
    expect(withClassOfBase(HELMET, classOfBase)).toBe(HELMET)
  })
})

describe('stored wish', () => {
  it('asks GGG for the same as the link it was made from, for every example item', async () => {
    for (const [name, text] of Object.entries({ ...GEAR_ITEMS, ...EXAMPLE_ITEMS })) {
      const parsed = parseItemText(text)
      if (!parsed.ok) throw new Error(name)
      const state = editorFromItem(parsed.item, matchItemMods(parsed.item, list.index), text)
      const found = priceCheckSearch(state)
      expect(found, name).not.toBeNull()
      const link = await readTradeLink(await buildTradeLink('Standard', found!.query))
      if (!link.ok) throw new Error(link.problem)
      const imported = editorFromTradeQuery(link.query, list.stats)
      expect(leftOutOf(imported), name).toBeNull()
      const wish = withClassOfBase(imported.state, classOfBase)
      const source = gearSourceOf(newGearWish(wish))
      if (source.kind !== 'wish') throw new Error(name)
      expect(buildEditorQuery(readGearWish(source.search, list)!), name).toEqual(found!.query)
      // The class is known before the list is there, so the slots never wait for it.
      const placed = planGear(createGearSet(), { kind: 'wish', search: source.search, state: readGearWish(source.search)! })
      expect(placed, name).toMatchObject({ kind: 'put', place: (planGearPaste(createGearSet(), text) as { place: string }).place })
    }
  })

  it('never keeps an item', () => {
    const state = { ...HELMET, item: { itemClass: 'Helmets', rarity: 'rare' as const, source: EXAMPLE_ITEMS.helmet } }
    expect(gearWishSearch(state)).toBe(gearWishSearch(HELMET))
  })

  it('has room for the largest search', () => {
    const widest = [...list.stats].sort((a, b) => Math.max(...Object.values(b.origins).map(ids => ids.join().length)) - Math.max(...Object.values(a.origins).map(ids => ids.join().length)))
    const rows = LABEL_ROWS.filter(({ group }) => group !== 'total').map(({ group, label }) => withRowLimits(labelRow(group, label), 12345.25, 23456.25, 100))
    for (const stat of widest.slice(0, MAX_TRADE_STATS)) rows.push(withRowLimits(statRow(stat, rows), 12345.25, 23456.25, 100))
    const text = gearWishSearch(search({ rows }))
    expect(text.length).toBeLessThan(MAX_GEAR_SEARCH_LENGTH)
    expect(readGearWish(text, list)!.rows).toHaveLength(rows.length)
  })

  it('refuses what is broken, too large or asks for nothing', () => {
    const broken = [
      '', 'x', '#search', '#search&', '#search&class=armour.nothing', '#search&o=total.life:5', '#search&f=javascript:alert(1)', '#set=abc',
      `#search&class=armour.helmet&name=${'x'.repeat(MAX_GEAR_SEARCH_LENGTH)}`,
      `#search&class=armour.helmet${'&f=total.life:1'.repeat(500)}`
    ]
    for (const text of broken) expect(readGearWish(text, list), text.slice(0, 60)).toBeNull()
  })
})

describe('wishes in a set', () => {
  const set: GearSet = {
    ...wear(['helmet', wishEntry(HELMET)], ['belt', wishEntry(ANYTHING)], ['jewels', wishEntry(search({ category: 'jewel' }))]),
    name: 'Endgame',
    bench: [wishEntry(SWORD)]
  }
  const sources = (from: GearSet) => [...wornEntries(from).map(({ place, entry }) => [place, entry.source, entry.note, entry.cost]), ...from.bench.map(entry => entry.source)]

  it('are stored, copied, saved in a file and loaded again with note and cost', () => {
    const noted = editEntry(set, set.slots.helmet!.id, { note: 'for the boss', cost: { amount: 3, currency: 'divine' } })
    expect(parseArmoury(serializeArmoury(storeOf(noted)))).toEqual(storeOf(noted))
    expect(sources(copyGearSet(noted, 'Copy'))).toEqual(sources(noted))
    const file = parseArmouryImport(buildArmouryExport([noted]))!
    expect(file.skipped).toBe(0)
    expect(sources(file.sets[0]!)).toEqual(sources(noted))
  })

  it('of a file are left out and counted when they are broken or in the wrong slot', () => {
    const wrong = wear(
      ['boots', wishEntry(HELMET)], ['gloves', createGearWish('#search&class=nothing')], ['ring1', createGearWish('hello')],
      ['jewels', wishEntry(HELMET)], ['ring2', wishEntry(ANYTHING)]
    )
    const file = parseArmouryImport(buildArmouryExport([{ ...wrong, bench: [createGearWish('#search&'), wishEntry(SWORD)] }]))!
    expect(wornEntries(file.sets[0]!).map(({ place }) => place)).toEqual(['ring2'])
    expect(file.sets[0]!.bench).toHaveLength(1)
    expect(file.skipped).toBe(5)
  })

  it('that were stored in another form do not break the set', () => {
    const raw = { sets: [{ id: 'a', slots: { helmet: { source: { kind: 'wish', search: 5 } }, body: { source: { kind: 'wish', search: 'x' } }, belt: { id: 'b', source: { kind: 'wish', search: gearWishSearch(ANYTHING), text: 'x' }, addedAt: 1 } } }] }
    expect(parseArmoury(JSON.stringify(raw)).sets[0]!.slots).toEqual({ belt: { id: 'b', source: { kind: 'wish', search: gearWishSearch(ANYTHING) }, addedAt: 1 } })
  })

  it('can be changed, which undo takes back without touching a later note', () => {
    const { id } = set.slots.helmet!
    const source = { kind: 'wish' as const, search: gearWishSearch({ ...HELMET, rarity: 'unique' }) }
    const before = storeOf(set)
    const after = replaceSet(before, editEntry(set, id, { source }))
    expect(after.sets[0]!.slots.helmet).toEqual({ ...set.slots.helmet, source })
    const noted = replaceSet(after, editEntry(after.sets[0]!, id, { note: 'later' }))
    expect(revertChange(noted, before, after).sets[0]!.slots.helmet).toEqual({ ...set.slots.helmet, note: 'later' })
  })

  it('only fit where their class belongs, without a class everywhere', () => {
    expect(fitsGearPlace(wishEntry(HELMET).source, 'helmet')).toBe(true)
    expect(fitsGearPlace(wishEntry(HELMET).source, 'boots')).toBe(false)
    expect(fitsGearPlace(wishEntry(ANYTHING).source, 'jewels')).toBe(true)
    expect(fitsGearPlace({ kind: 'wish', search: 'broken' }, 'helmet')).toBe(false)
  })

  it('count for the notices', () => {
    const quiver = createGearEntry(GEAR_ITEMS.rareQuiver)
    const notice = [{ kind: 'quiverWithoutBow', slot: 'off1', set: 1 }]
    expect(gearNotices(wear(['off1', quiver], ['main1', wishEntry(search({ category: 'weapon.bow' }))]))).toEqual([])
    expect(gearNotices(wear(['off1', quiver], ['main1', wishEntry(ANYTHING)]))).toEqual([])
    expect(gearNotices(wear(['off1', quiver], ['main1', wishEntry(SWORD)]))).toEqual(notice)
    expect(gearNotices(wear(['off1', wishEntry(search({ category: 'armour.quiver' }))]))).toEqual(notice)
  })
})

describe('card of a wish', () => {
  it('names every value as the least or the most that is wanted', () => {
    const state = search({
      category: 'weapon.crossbow',
      rows: [
        life,
        withRowLimits(labelRow('property', 'reload_time'), undefined, 0.8, 100),
        withRowLimits(labelRow('item', 'ilvl'), 75, 80, 100),
        withRowLimits(labelRow('total', 'mana'), undefined, 50, 100),
        labelRow('total', 'strength'),
        { ...labelRow('total', 'dexterity'), min: 5, selected: false }
      ]
    })
    const lines = previewSections(withLimits(buildItemPreview(state), state)).flat().map(({ label, text, limit, otherLimit }) => [label ?? text, limit, otherLimit])
    expect(lines).toEqual([
      ['Reload Time', 'max', undefined],
      ['Item Level', 'min', { side: 'max', value: 80 }],
      ['+80 to maximum Life', 'min', undefined],
      ['+# to maximum Mana', undefined, { side: 'max', value: 50 }],
      ['+# to Strength', undefined, undefined]
    ])
  })
})
