import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SHARE_OPTIONS,
  isSharedSetHash,
  MAX_SHARED_SET_LENGTH,
  readSharedSet,
  sharedGearSet,
  sharedSetHash,
  SHARED_SET_VERSION,
  summarizeShare,
  type ShareOptions
} from '~/utils/gearShare'
import {
  allEntries,
  benchEntry,
  buildArmouryExport,
  createGearEntry,
  createGearSet,
  createGearWish,
  editEntry,
  MAX_GEAR_BENCH,
  MAX_GEAR_JEWELS,
  MAX_GEAR_NOTE_LENGTH,
  parseArmouryImport,
  placedEntries,
  putEntry,
  withCharacter,
  type GearEntry,
  type GearSet
} from '~/utils/gearStore'
import { GEAR_SLOT_IDS, gearSlotsFor, type GearPlace } from '~/utils/gearSlots'
import { isEditorHash } from '~/utils/itemEditorLink'
import { MAX_ITEM_TEXT_LENGTH, parseItemText, withoutItemPrice } from '~/utils/itemText'
import { packText, unpackText } from '~/utils/textPacking'
import { FULL_GEAR, uniqueItem } from './gearSets'
import { GEAR_ITEMS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

afterEach(() => vi.unstubAllGlobals())

const ALL: ShareOptions = { notes: true, costs: true, bench: true }
const BOOTS_WISH = '#search&class=armour.boots&f=total.life:80'
const JEWEL_WISH = '#search&class=jewel&f=total.life:5'
const CHARACTER: GearSet['character'] = { stage: 'act4', bonuses: { garukhan: false }, trials: { fireTrial: 'attribute' }, rest: { fire: 12, chaos: 0 }, maximum: { lightning: 1 } }

/** Everything a set can have: three weapon sets, jewels, both kinds of wishes, a bench, notes, costs and a character. */
const SET: GearSet = (() => {
  const wished: Array<[GearPlace, GearEntry]> = [
    ['boots', createGearWish(BOOTS_WISH)],
    ['belt', createGearEntry(GEAR_ITEMS.rareBelt)],
    ['jewels', createGearWish(JEWEL_WISH)]
  ]
  const named: GearSet = { ...FULL_GEAR, name: 'Endgame', weaponSet: 3 }
  const gear = wished.reduce<GearSet>((set, [place, entry]) => putEntry(set, place, entry, 'wish'), named)
  const full = [GEAR_ITEMS.normalBelt, GEAR_ITEMS.rareQuiver].reduce<GearSet>((set, text) => benchEntry(set, createGearEntry(text)), gear)
  const noted = editEntry(full, full.slots.helmet!.id, { note: 'from Bob', cost: { amount: 1.5, currency: 'divine' } })
  return withCharacter(editEntry(noted, full.bench[0]!.id, { note: 'old one', cost: { amount: 2, currency: 'chaos' } }), CHARACTER)
})()

const textsOf = (set: GearSet) => allEntries(set).flatMap(({ source }) => source.kind === 'item' ? [source.text] : [])
/** Without what only means something in one browser. */
const contentOf = (set: GearSet) => sharedGearSet(set, ALL)
async function shared(set: GearSet, options: Partial<ShareOptions> = {}) {
  const link = await sharedSetHash(sharedGearSet(set, { ...DEFAULT_SHARE_OPTIONS, ...options }))
  if (!link.ok) throw new Error(link.problem)
  const found = await readSharedSet(link.hash)
  if (!found.ok) throw new Error(found.problem)
  return { ...found, hash: link.hash }
}
const linkOf = async (content: unknown, version: unknown = SHARED_SET_VERSION) => `#set=${version}.${await packText(typeof content === 'string' ? content : JSON.stringify(content))}`

describe('link of a set', () => {
  it('gives back everything the visitor chose to share', async () => {
    const { set, skipped, hash } = await shared(SET, ALL)
    expect(contentOf(set)).toEqual(contentOf(SET))
    expect(contentOf(set)).toMatchObject({ name: 'Endgame', weaponSet: 3, character: { stage: 'act4', rest: { fire: 12, chaos: 0 }, maximum: { lightning: 1 } } })
    expect(Object.keys(set.slots).sort()).toEqual(Object.keys(SET.slots).sort())
    expect(set.wishes.boots?.[0]!.source).toEqual({ kind: 'wish', search: BOOTS_WISH })
    expect(set.wishes.belt?.[0]!.source.kind).toBe('item')
    expect(skipped).toBe(0)
    expect(hash).toMatch(/^#set=1\.[\w-]+$/)
  })

  it('leaves out notes, costs and the bench unless they are chosen', async () => {
    const { set, hash } = await shared(SET)
    expect(set.bench).toEqual([])
    expect(allEntries(set).some(({ note, cost }) => note || cost)).toBe(false)
    expect(textsOf(set).join('\n')).not.toMatch(/Note:|~b\/o|~price/i)
    expect(await unpackText(hash.slice('#set=1.'.length), 1_000_000)).not.toMatch(/Note:|from Bob|divine/)
    // The items themselves are complete.
    expect(placedEntries(set).map(({ place }) => place)).toEqual(placedEntries(SET).map(({ place }) => place))
    expect(textsOf(set)).toEqual(textsOf({ ...SET, bench: [] }).map(withoutItemPrice))
  })

  it('adds each of them on its own', async () => {
    const notes = (await shared(SET, { notes: true })).set
    expect(notes.slots.helmet).toMatchObject({ note: 'from Bob' })
    expect(notes.slots.helmet!.cost).toBeUndefined()
    expect(textsOf(notes).join()).not.toMatch(/Note:/)

    const costs = (await shared(SET, { costs: true })).set
    expect(costs.slots.helmet).toMatchObject({ cost: { amount: 1.5, currency: 'divine' } })
    expect(costs.slots.helmet!.note).toBeUndefined()
    expect(textsOf(costs).join()).toContain('Note: ~b/o 10 exalted')

    const bench = (await shared(SET, { bench: true })).set
    expect(bench.bench).toHaveLength(2)
    expect(JSON.stringify(bench)).not.toMatch(/Note:|old one|chaos","/)
  })

  it('gives nothing away that only matters in this browser', () => {
    const original = { ...SET, jewels: [{ ...SET.jewels[0]!, source: { kind: 'item' as const, text: GEAR_ITEMS.rareJewel, original: `${GEAR_ITEMS.rareJewel}\nNote: ~b/o 1 divine` } }] }
    const text = JSON.stringify(sharedGearSet(original, DEFAULT_SHARE_OPTIONS))
    expect(text).not.toMatch(/"(?:id|addedAt|original)"/)
    expect(text).not.toContain(SET.id)
  })

  it('removes the price of an item however it is written, and nothing else', () => {
    const text = GEAR_ITEMS.rareBelt.replace('Note: ~b/o 10 exalted', ' note: ~price 7 divine')
    for (const given of [GEAR_ITEMS.rareBelt, text, GEAR_ITEMS.rareBelt.replace(/\n/g, '\r\n')]) {
      expect(withoutItemPrice(given)).toBe(GEAR_ITEMS.rareBelt.replace(/\n-+\nNote: .*$/, ''))
      const [before, after] = [given, withoutItemPrice(given)].map(parseItemText)
      expect(before).toMatchObject({ item: { price: expect.anything() } })
      expect(after).toEqual({ ok: true, item: { ...before!.ok && before!.item, price: undefined } })
    }
    expect(withoutItemPrice(EXAMPLE_ITEMS.ring)).toBe(EXAMPLE_ITEMS.ring.trim())
  })

  it('reads the same content from a file', () => {
    const content = sharedGearSet(SET, { ...DEFAULT_SHARE_OPTIONS, notes: true })
    const found = parseArmouryImport(buildArmouryExport([content]))!
    expect(found.skipped).toBe(0)
    expect(sharedGearSet(found.sets[0]!, ALL)).toEqual(content)
  })

  it('counts what it contains and what could be added', () => {
    expect(summarizeShare(SET, { bench: false })).toMatchObject({ name: 'Endgame', worn: 16, jewels: 3, wishes: 3, notes: 1, bench: 2, character: { stage: 'act4' } })
    const [without, withBench] = [false, true].map(bench => summarizeShare(SET, { bench }))
    expect(withBench!.notes).toBe(2)
    // Both on the bench have a price in their text.
    expect(withBench!.costs).toBe(without!.costs + 2)
  })
})

describe('foreign links', () => {
  it('tells its links from those of the price check', () => {
    expect(isSharedSetHash('#set=1.abc')).toBe(true)
    for (const hash of ['', '#', '#set', '#search&set=1.abc', '#settings']) expect(isSharedSetHash(hash)).toBe(false)
    expect(isEditorHash('#set=1.abc')).toBe(false)
  })

  it('names the problem of broken, newer and oversized links', async () => {
    const { hash } = await shared(SET)
    const problemOf = async (given: string) => {
      const result = await readSharedSet(given)
      return result.ok ? null : result.problem
    }
    const broken = [
      '#set=', '#set=1', '#set=1.', '#set=abc', '#set=x.abc', '#set=0.abc', '#set=-1.abc', '#set=1.%%%', '#search&f=total.life:50',
      hash.slice(0, -40), hash.replace('#set=1.', '#set=1.x'),
      ...await Promise.all(['', 'no json', '[]', 'null', '{}', { slots: { helmet: 5 } }, { sets: [SET] }].map(content => linkOf(content)))
    ]
    for (const given of broken) expect(await problemOf(given), given.slice(0, 40)).toBe('broken')
    expect(await problemOf(await linkOf(sharedGearSet(SET, ALL), 2))).toBe('newer')
    expect(await problemOf('#set=99.whatever')).toBe('newer')
    expect(await problemOf(`#set=1.${'A'.repeat(MAX_SHARED_SET_LENGTH)}`)).toBe('tooLong')
    // A few bytes that would become many megabytes.
    expect(await problemOf(await linkOf(`{"name":"${'a'.repeat(20_000_000)}"}`))).toBe('broken')
  })

  it('leaves out what it cannot use and says how much', async () => {
    const item = (text: string, more = {}) => ({ source: { kind: 'item', text }, ...more })
    const { set, skipped } = await readSharedSet(await linkOf({
      id: 'first',
      name: `  ${'N'.repeat(200)} `,
      weaponSet: 7,
      activeSet: 'x',
      slots: {
        helmet: item(EXAMPLE_ITEMS.helmet, { id: 'mine', note: 'n'.repeat(5000), cost: { amount: -1, currency: '<b>' } }),
        boots: item(EXAMPLE_ITEMS.ring),
        gloves: item('no item at all'),
        belt: item('x'.repeat(MAX_ITEM_TEXT_LENGTH + 1)),
        nowhere: item(EXAMPLE_ITEMS.ring)
      },
      wishes: { boots: [{ source: { kind: 'wish', search: 'javascript:alert(1)' } }, { source: { kind: 'wish', search: BOOTS_WISH } }], __proto__: [] },
      jewels: [item(GEAR_ITEMS.rareJewel), null, item(EXAMPLE_ITEMS.ring)],
      bench: [{ source: { kind: 'wish', search: BOOTS_WISH } }],
      character: { stage: 'act99', rest: { fire: 1e9, water: 3 }, bonuses: 'all' }
    })) as Extract<Awaited<ReturnType<typeof readSharedSet>>, { ok: true }>
    expect(placedEntries(set).map(({ place }) => place)).toEqual(['helmet', 'jewels'])
    expect(skipped).toBe(9)
    expect(set.name).toHaveLength(60)
    expect(set.weaponSet).toBe(1)
    expect(set.slots.helmet!.note).toHaveLength(MAX_GEAR_NOTE_LENGTH)
    expect(set.slots.helmet!.cost).toBeUndefined()
    expect(set.character).toEqual({ rest: { fire: 500 } })
    expect([set.id, set.slots.helmet!.id]).not.toContain('mine')
    expect(set.id).not.toBe('first')
  })

  it('says when the browser cannot pack or unpack', async () => {
    const { hash } = await shared(SET)
    vi.stubGlobal('CompressionStream', undefined)
    expect(await sharedSetHash(sharedGearSet(SET, ALL))).toEqual({ ok: false, problem: 'unsupported' })
    expect(await readSharedSet(hash)).toEqual({ ok: false, problem: 'unsupported' })
  })
})

describe('size of a link', () => {
  let seed = 1
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  /** Items of different owners are never the same. */
  const rerolled = (text: string) => text.replace(/\d+(?=[^\n]*\(\d)/g, number => String(Math.max(1, Math.round(Number(number) * (0.5 + random())))))
  const TEXTS = [...Object.values(EXAMPLE_ITEMS), ...Object.values(GEAR_ITEMS)]
  const benched = (set: GearSet, count: number) => Array.from({ length: count }, (_, i) => TEXTS[i % TEXTS.length]!).reduce((next, text) => benchEntry(next, createGearEntry(rerolled(text))), set)

  it('fits a whole character, also with a full bench', async () => {
    const lengths = {
      full: (await shared(SET)).hash.length,
      everything: (await shared(SET, ALL)).hash.length,
      bench60: (await shared(benched({ ...SET, bench: [] }, MAX_GEAR_BENCH), ALL)).hash.length
    }
    expect(lengths.full).toBeLessThan(10_000)
    expect(lengths.everything).toBeGreaterThan(lengths.full)
    expect(lengths.everything).toBeLessThan(12_000)
    expect(lengths.bench60).toBeLessThan(60_000)
  })

  it('packs the largest set there can be and says that it is too long for a link', async () => {
    const letters = 'abcdefghijklmnopqrstuvwxyz0123456789'
    const fill = (length: number) => Array.from({ length }, (_, i) => i % 60 === 59 ? '\n' : letters[Math.floor(random() * letters.length)]).join('')
    const long = (itemClass: string) => {
      const head = uniqueItem(itemClass, 'Limited to: 1')
      return `${head}\n${fill(MAX_ITEM_TEXT_LENGTH - head.length - 1)}`.trim()
    }
    const classFor = (place: GearPlace) => ['Helmets', 'Body Armours', 'Gloves', 'Boots', 'Belts', 'Amulets', 'Rings', 'Life Flasks', 'Mana Flasks', 'Charms', 'Two Hand Swords', 'Shields'].find(itemClass => place !== 'jewels' && gearSlotsFor(itemClass).includes(place))!
    const note = fill(MAX_GEAR_NOTE_LENGTH).trim()
    const entry = (itemClass: string) => ({ ...createGearEntry(long(itemClass)), note })
    const huge: GearSet = {
      ...createGearSet('Huge'),
      slots: Object.fromEntries(GEAR_SLOT_IDS.map(slot => [slot, entry(classFor(slot))])),
      wishes: Object.fromEntries(GEAR_SLOT_IDS.map(slot => [slot, [entry(classFor(slot))]])),
      jewels: Array.from({ length: MAX_GEAR_JEWELS }, () => entry('Jewels')),
      bench: Array.from({ length: MAX_GEAR_BENCH }, () => entry('Rings'))
    }
    const text = JSON.stringify(sharedGearSet(huge, ALL))
    expect(text.length).toBeGreaterThan(1_400_000)
    const packed = (await packText(text))!
    expect(packed.length).toBeGreaterThan(MAX_SHARED_SET_LENGTH)
    expect(await unpackText(packed, 4_000_000)).toBe(text)
    expect(await sharedSetHash(sharedGearSet(huge, ALL))).toEqual({ ok: false, problem: 'tooLong' })
    // Half of it still is a link.
    const { set, skipped } = await shared({ ...huge, bench: [], wishes: {} }, ALL)
    expect(skipped).toBe(0)
    expect(allEntries(set)).toHaveLength(GEAR_SLOT_IDS.length + MAX_GEAR_JEWELS)
  })
})
