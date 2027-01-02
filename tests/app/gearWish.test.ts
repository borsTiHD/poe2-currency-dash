import { describe, expect, it } from 'vitest'
import artFile from '~~/shared/data/itemArt.json'
import { MAX_TRADE_STATS } from '~~/shared/utils/tradeQuery'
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
  hasJewelRoom,
  MAX_GEAR_JEWELS,
  parseArmoury,
  parseArmouryImport,
  placedEntries,
  putEntry,
  removeEntry,
  replaceSet,
  revertChange,
  serializeArmoury,
  wearEntry,
  wishedEntries,
  wornEntries,
  type ArmouryStore,
  type GearEntry,
  type GearSet
} from '~/utils/gearStore'
import { blankWish, gearWishSearch, MAX_GEAR_SEARCH_LENGTH, readGearWish, withClassOfBase } from '~/utils/gearWish'
import { gearKindOf, itemClassOfArt } from '~/utils/itemClasses'
import { buildEditorQuery, editorFromItem, emptyEditor, LABEL_ROWS, labelRow, statRow, withRowLimits, type ItemEditorState } from '~/utils/itemEditor'
import { buildItemPreview, previewSections, withLimits } from '~/utils/itemPreview'
import { parseItemText } from '~/utils/itemText'
import { priceCheckSearch } from '~/utils/priceCheck'
import { editorFromTradeQuery, leftOutOf, readTradeLink } from '~/utils/tradeLinkImport'
import { matchItemMods } from '~/utils/tradeStatMatch'
import { buildTradeLink } from '~/utils/tradeLink'
import { STAT_LIST as list } from './gearSets'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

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
    expect(plan(set, search({ category: 'accessory.ring' }), 'ring2')).toMatchObject({ kind: 'put', place: 'ring2' })
    expect(plan(set, search({ category: 'jewel' }))).toMatchObject({ kind: 'put', place: 'jewels' })
    expect(plan(set, search({ category: 'armour.focus' }), 'off3')).toMatchObject({ kind: 'put', place: 'off3' })
    expect(plan(set, search({ category: 'map.waystone' }))).toEqual({ kind: 'problem', problem: 'notGear', itemClass: 'Waystones' })
    expect(plan(set, emptyEditor())).toEqual({ kind: 'problem', problem: 'emptySearch' })
    // The clicked slot does not fit.
    expect(plan(set, HELMET, 'boots')).toMatchObject({ kind: 'put', place: 'helmet' })
  })

  it('without a class is the clicked one, else the visitor is asked', () => {
    const set = wear(['gloves', createGearEntry(EXAMPLE_ITEMS.gloves)])
    expect(plan(set, ANYTHING, 'amulet')).toMatchObject({ kind: 'put', place: 'amulet' })
    expect(plan(set, ANYTHING, 'gloves')).toMatchObject({ kind: 'put', place: 'gloves' })
    const asked = plan(set, ANYTHING)
    if (asked.kind !== 'ask') throw new Error(asked.kind)
    expect(asked.options).toEqual(['main1', 'off1', 'helmet', 'body', 'gloves', 'boots', 'belt', 'amulet', 'ring1', 'ring2', 'lifeFlask', 'manaFlask', 'charm1', 'charm2', 'charm3', 'jewels'])
    const full = { ...set, wishes: { jewels: Array.from({ length: MAX_GEAR_JEWELS }, () => createGearEntry('x')) } }
    expect(plan(full, ANYTHING)).toMatchObject({ kind: 'ask', options: asked.options.filter(place => place !== 'jewels') })
  })

  it('is the one of the worn item, which stays there', () => {
    const set = wear(['helmet', createGearEntry(EXAMPLE_ITEMS.helmet)], ['gloves', wishEntry(search({ category: 'armour.gloves' }))], ['main1', wishEntry(SWORD)])
    expect(plan(set, HELMET)).toMatchObject({ kind: 'put', place: 'helmet' })
    expect(planGearPaste(set, EXAMPLE_ITEMS.gloves)).toMatchObject({ kind: 'put', place: 'gloves' })
    expect(planGearPaste(set, TWIN_SWORDS.first)).toMatchObject({ kind: 'put', place: 'main1' })
    const both = putEntry(putEntry(set, 'helmet', wishEntry(HELMET)), 'gloves', createGearEntry(EXAMPLE_ITEMS.gloves))
    expect(wornEntries(both).map(({ place }) => place)).toEqual(['helmet', 'gloves'])
    expect(wishedEntries(both).map(({ place }) => place)).toEqual(['main1', 'helmet', 'gloves'])
    // Only what is there of the same kind has to be asked about.
    expect(plan(both, search({ category: 'armour.helmet' }))).toMatchObject({ kind: 'compare', place: 'helmet' })
    expect(planGearPaste(both, GEAR_ITEMS.rareBelt)).toMatchObject({ kind: 'put', place: 'belt' })
  })

  it('is asked for when it could mean several items', () => {
    const ring = search({ category: 'accessory.ring' })
    const charm = search({ category: 'flask.charm' })
    // Without an item one is as good as the other.
    expect(plan(createGearSet(), ring)).toMatchObject({ kind: 'put', place: 'ring1' })
    expect(plan(createGearSet(), charm)).toMatchObject({ kind: 'put', place: 'charm1' })
    const worn = wear(['ring1', createGearEntry(EXAMPLE_ITEMS.ring)], ['main1', createGearEntry(TWIN_SWORDS.first)], ['charm2', createGearEntry(EXAMPLE_ITEMS.charm)])
    expect(plan(worn, ring)).toMatchObject({ kind: 'ask', options: ['ring1', 'ring2'] })
    expect(plan(worn, ring, 'ring1')).toMatchObject({ kind: 'put', place: 'ring1' })
    expect(plan(worn, charm)).toMatchObject({ kind: 'ask', options: ['charm1', 'charm2', 'charm3'] })
    const sword = plan(worn, SWORD)
    expect(sword).toMatchObject({ kind: 'ask' })
    expect((sword as { options: string[] }).options.slice(0, 2)).toEqual(['main1', 'off1'])
    // One of the rings has a wish already, so only the other one is left.
    expect(plan(putEntry(worn, 'ring1', wishEntry(HELMET)), ring)).toMatchObject({ kind: 'put', place: 'ring2' })
  })

  it('by hand starts with the class of the slot, where there is only one', () => {
    expect(['helmet', 'ring2', 'charm3', 'lifeFlask', 'jewels', 'main1', 'off2'].map(place => blankWish(place as GearPlace).category)).toEqual(['armour.helmet', 'accessory.ring', 'flask.charm', 'flask.life', 'jewel', '', ''])
    expect(blankWish('main1', 'One Hand Swords').category).toBe('weapon.onesword')
    expect(blankWish('off1', 'Helmets').category).toBe('')
  })

  it('finds the same wish again', () => {
    const ring = search({ category: 'accessory.ring', rows: [life] })
    const set = wear(['ring1', wishEntry(ring)], ['belt', wishEntry(ANYTHING)])
    expect(plan(set, ring)).toMatchObject({ kind: 'same', place: 'ring1', entryId: set.wishes.ring1![0]!.id, free: 'ring2' })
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
    name: 'Endgame'
  }
  const sources = (from: GearSet) => placedEntries(from).map(({ place, entry }) => [place, entry.source, entry.note, entry.cost])

  it('are stored, copied, saved in a file and loaded again with note and cost', () => {
    const noted = editEntry(set, set.wishes.helmet![0]!.id, { note: 'for the boss', cost: { amount: 3, currency: 'divine' } })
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
    const file = parseArmouryImport(buildArmouryExport([{ ...wrong, bench: [wishEntry(SWORD)] }]))!
    expect(placedEntries(file.sets[0]!).map(({ place }) => place)).toEqual(['ring2'])
    // The bench is for items the character has.
    expect(file.sets[0]!.bench).toEqual([])
    expect(file.skipped).toBe(5)
  })

  it('that were stored in another form do not break the set', () => {
    const raw = { sets: [{ id: 'a', slots: { helmet: { source: { kind: 'wish', search: 5 } }, body: { source: { kind: 'wish', search: 'x' } }, belt: { id: 'b', source: { kind: 'wish', search: gearWishSearch(ANYTHING), text: 'x' }, addedAt: 1 } } }] }
    expect(parseArmoury(JSON.stringify(raw)).sets[0]!.wishes).toEqual({ belt: [{ id: 'b', source: { kind: 'wish', search: gearWishSearch(ANYTHING) }, addedAt: 1 }] })
  })

  it('for jewels move out of the worn ones, and take no room from them', () => {
    const [worn, search, item] = [createGearEntry(GEAR_ITEMS.rareJewel), createGearWish('#search&class=jewel'), createGearEntry(GEAR_ITEMS.affinityJewel)]
    const old = { sets: [{ ...createGearSet('Old', 'old'), jewels: [search, worn], wishes: { jewels: [item] } }] }
    const read = parseArmoury(JSON.stringify(old)).sets[0]!
    expect([read.jewels, read.wishes]).toEqual([[worn], { jewels: [item, search] }])
    expect(parseArmoury(JSON.stringify({ sets: [read] })).sets[0]).toEqual(read)
    const file = parseArmouryImport(buildArmouryExport([read]))!
    expect([file.skipped, file.sets[0]!.wishes.jewels?.map(({ source }) => source)]).toEqual([0, [item.source, search.source]])

    const full = { ...createGearSet(), jewels: Array.from({ length: MAX_GEAR_JEWELS }, () => createGearEntry('x')) }
    expect([hasJewelRoom(full, 'worn'), hasJewelRoom(full, 'wish')]).toEqual([false, true])
  })

  it('that took the place of an item before move to their own place', () => {
    const wish = { ...wishEntry(HELMET), note: 'mine', cost: { amount: 1, currency: 'divine' } }
    const item = createGearEntry(EXAMPLE_ITEMS.gloves)
    const { wishes: _, ...old } = { ...createGearSet('Old', 'old'), slots: { helmet: wish, gloves: item } }
    const store = parseArmoury(JSON.stringify({ version: 1, activeSet: 'old', sets: [old] }))
    expect(store.sets[0]).toMatchObject({ slots: { gloves: item }, wishes: { helmet: [wish] } })
    expect(store.sets[0]!.slots).not.toHaveProperty('helmet')
    expect(parseArmoury(serializeArmoury(store))).toEqual(store)
    const file = parseArmouryImport(buildArmouryExport([old as unknown as GearSet]))!
    expect([file.skipped, sources(file.sets[0]!)]).toEqual([0, sources(store.sets[0]!)])
  })

  it('can be items of somebody else, which are put on once they are bought', () => {
    const offer = { ...createGearEntry(EXAMPLE_ITEMS.helmet), note: 'seen for 5 divine' }
    const own = createGearEntry('Item Class: Helmets\nRarity: Normal\nIron Greathelm\n--------\nItem Level: 1')
    const wished = putEntry(wear(['helmet', own]), 'helmet', offer, 'wish')
    expect([wished.slots.helmet, wished.wishes.helmet]).toEqual([own, [offer]])
    expect(parseArmoury(serializeArmoury(storeOf(wished)))).toEqual(storeOf(wished))
    expect(parseArmouryImport(buildArmouryExport([wished]))!.sets[0]!.wishes.helmet).toMatchObject([{ source: offer.source, note: offer.note }])
    // It is wanted, not there: pasting it again can mean that it was bought.
    expect(planGearPaste(wished, EXAMPLE_ITEMS.helmet)).toMatchObject({ kind: 'compare', place: 'helmet', role: 'worn' })
    expect(planGearPaste(wished, EXAMPLE_ITEMS.helmet, 'helmet', 'wish')).toMatchObject({ kind: 'same', entryId: offer.id, role: 'wish' })
    const worn = wearEntry(wished, offer, { place: 'helmet' })
    expect([worn.slots.helmet, worn.wishes, worn.bench]).toEqual([offer, {}, [own]])
    expect(revertChange(storeOf(worn), storeOf(wished), storeOf(worn))).toEqual(storeOf(wished))
  })

  it('never get more than there is room for', () => {
    const [first, second] = [wishEntry(HELMET), wishEntry(ANYTHING)]
    const replaced = putEntry(putEntry(createGearSet('', 'a'), 'helmet', first), 'helmet', second)
    expect(replaced.wishes.helmet).toEqual([second])
    const file = { version: 1, activeSet: 'a', sets: [{ id: 'a', slots: { helmet: first }, wishes: { helmet: [second, wishEntry(SWORD)], boots: 'x', belt: [null, 5] } }] }
    expect(parseArmoury(JSON.stringify(file)).sets[0]!.wishes).toEqual({ helmet: [second] })
    // Undo of a removed wish when another one is there by now.
    const before = storeOf(putEntry(createGearSet('', 'a'), 'helmet', first))
    const removed = replaceSet(before, removeEntry(before.sets[0]!, first.id))
    const other = replaceSet(removed, putEntry(removed.sets[0]!, 'helmet', second))
    expect(revertChange(other, before, removed)).toEqual(other)
  })

  it('stay when the item of the slot is removed, and undo of one leaves the other alone', () => {
    const both = putEntry(set, 'helmet', createGearEntry(EXAMPLE_ITEMS.helmet))
    const without = removeEntry(both, both.slots.helmet!.id)
    expect(without.wishes).toEqual(both.wishes)
    const [before, after] = [storeOf(set), storeOf(both)]
    const noted = replaceSet(after, editEntry(both, both.wishes.helmet![0]!.id, { note: 'later' }))
    const undone = revertChange(noted, before, after).sets[0]!
    expect(undone.slots).toEqual({})
    expect(undone.wishes.helmet).toMatchObject([{ note: 'later' }])
  })

  it('can be changed, which undo takes back without touching a later note', () => {
    const { id } = set.wishes.helmet![0]!
    const source = { kind: 'wish' as const, search: gearWishSearch({ ...HELMET, rarity: 'unique' }) }
    const before = storeOf(set)
    const after = replaceSet(before, editEntry(set, id, { source }))
    expect(after.sets[0]!.wishes.helmet).toEqual([{ ...set.wishes.helmet![0], source }])
    const noted = replaceSet(after, editEntry(after.sets[0]!, id, { note: 'later' }))
    expect(revertChange(noted, before, after).sets[0]!.wishes.helmet).toEqual([{ ...set.wishes.helmet![0], note: 'later' }])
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
    expect(gearNotices(wear(['off1', quiver], ['main1', createGearEntry(GEAR_ITEMS.talisman)], ['main1', wishEntry(search({ category: 'weapon.bow' }))]))).toEqual(notice)
    // Nothing is worn yet.
    expect(gearNotices(wear(['off1', wishEntry(search({ category: 'armour.quiver' }))]))).toEqual([])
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
