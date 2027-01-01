import { describe, expect, it } from 'vitest'
import tierFile from '~~/shared/data/modTiers.json'
import type { ModTierTable } from '~~/shared/utils/modTiers'
import { MAX_ITEM_TEXT_LENGTH, parseItemText } from '~/utils/itemText'
import {
  addableStats,
  addedText,
  addedTier,
  editedText,
  editedTier,
  editItemText,
  emptyEdit,
  isComplete,
  itemTextChanges,
  MAX_ITEM_VALUE,
  missingValue,
  newAddedMod,
  outdatedValues,
  possibleValue,
  readEditableItem,
  restoreOriginal,
  type AddedMod,
  type EditableItem,
  type EditableMod,
  type ItemEdit
} from '~/utils/itemTextEdit'
import { modLadders } from '~/utils/modTiers'
import { STAT_LIST, uniqueItem } from './gearSets'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { CHEST_TEXT, EXAMPLE_ITEMS } from './itemTexts'

const TIERS = tierFile as unknown as ModTierTable
const ALL_ITEMS = Object.entries({ CHEST_TEXT, ...EXAMPLE_ITEMS, ...GEAR_ITEMS, ...TWIN_SWORDS })

const read = (text: string): EditableItem => readEditableItem(text, STAT_LIST.index)!
const write = (item: EditableItem, edit: Partial<ItemEdit>): string => {
  const result = editItemText(item, { ...emptyEdit(), ...edit })
  if (!result.ok) throw new Error(result.problem)
  return result.text
}
const parsed = (text: string) => {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  return result.item
}
const modOf = (item: EditableItem, part: string): EditableMod => item.mods.find(mod => mod.parts.some(({ text }) => text.includes(part)))!
/** Sets the values of the mod with this text, in their order. */
function change(text: string, part: string, ...values: number[]): string {
  const item = read(text)
  const numbers = modOf(item, part).parts.find(entry => entry.text.includes(part))!.numbers
  return write(item, { values: Object.fromEntries(values.map((value, at) => [numbers[at]!.key, possibleValue(numbers[at]!, value)])) })
}
const remove = (text: string, ...parts: string[]) => {
  const item = read(text)
  return write(item, { removed: parts.map(part => modOf(item, part).key) })
}
const statOf = (text: string) => STAT_LIST.stats.find(stat => stat.text === text)!
const added = (text: string, itemClass: string | undefined, values: number[], extra: Partial<AddedMod> = {}): AddedMod =>
  ({ ...newAddedMod(statOf(text), 'new', itemClass, TIERS), values, ...extra })
/** Lines that are only in one of the two texts. */
function diff(before: string, after: string) {
  const [old, now] = [before.split('\n'), after.split('\n')]
  return { gone: old.filter(line => !now.includes(line)), come: now.filter(line => !old.includes(line)) }
}

describe('reading an item to change it', () => {
  it.each(ALL_ITEMS)('gives back %s as it was when nothing was changed', (_, text) => {
    for (const given of [text, text.replace(/\n/g, '\r\n'), `\n  ${text}\n\n`]) {
      const item = read(given)
      expect(write(item, {})).toBe(given)
      const same = Object.fromEntries([...item.values, ...item.mods.flatMap(mod => mod.parts)].flatMap(({ numbers }) => numbers.map(({ key, value }) => [key, value])))
      expect(write(item, { values: same })).toBe(given)
    }
  })

  it.each(ALL_ITEMS)('lists every mod of %s once', (_, text) => {
    const { mods, item } = read(text)
    expect(new Set(mods.map(({ key }) => key)).size).toBe(mods.length)
    const lines = mods.flatMap(mod => mod.lines.lines)
    expect(new Set(lines).size).toBe(lines.length)
    for (const mod of mods) expect(item.mods.some(({ kind }) => kind === mod.kind)).toBe(true)
  })

  it('shows values as the game does, with the quality of jewellery', () => {
    const { mods } = read(GEAR_ITEMS.qualityRing)
    const ofElements = mods.filter(({ parts }) => parts[0]!.text.includes('all Elemental')).map(({ parts }) => parts[0]!.numbers[0]!)
    expect(ofElements.map(({ value, increase }) => [value, increase])).toEqual([[8, 20], [19, 20]])
  })

  it('reads values of the item itself, flasks and a decimal comma included', () => {
    const own = (text: string) => read(text).values.map(({ id, numbers }) => [id, ...numbers.map(({ value }) => value)])
    expect(own(EXAMPLE_ITEMS.sword)).toEqual([['physicalDamage', 370, 792], ['fireDamage', 32, 50], ['crit', 10.72], ['aps', 1]])
    expect(own(GEAR_ITEMS.uniqueManaFlask)).toEqual([['recovery', 881, 11.7], ['charges', 10, 30]])
    expect(own(GEAR_ITEMS.rareTarge)).toEqual([['block', 25], ['ar', 100], ['ev', 90]])
  })

  it('keeps several stats of one mod together and offers no numbers that are part of the wording', () => {
    expect(modOf(read(EXAMPLE_ITEMS.boots), 'Drop Blood').parts[0]!.numbers).toEqual([])
    const shield = read(GEAR_ITEMS.crestShield)
    expect(modOf(shield, 'to Armour').parts.map(({ text }) => text)).toEqual(['+10 to Armour', '+6 to maximum Energy Shield'])
    expect(readEditableItem('', STAT_LIST.index)).toBeNull()
  })
})

describe('changing values', () => {
  it('keeps header and range while the value fits them', () => {
    const text = change(EXAMPLE_ITEMS.chest, 'to maximum Life', 230)
    expect(diff(EXAMPLE_ITEMS.chest, text)).toEqual({ gone: ['+250(225-250) to maximum Life'], come: ['+230(225-250) to maximum Life'] })
  })

  it('takes range, tier and name away when the value is outside of them', () => {
    const text = change(EXAMPLE_ITEMS.chest, 'to maximum Life', 120)
    expect(diff(EXAMPLE_ITEMS.chest, text)).toEqual({
      gone: ['{ Prefix Modifier "Prime" (Tier: 1) — Life }', '+250(225-250) to maximum Life'],
      come: ['{ Prefix Modifier — Life }', '+120 to maximum Life']
    })
    const mod = parsed(text).mods.find(({ lines }) => lines[0] === '+120 to maximum Life')
    expect(mod).toMatchObject({ kind: 'explicit', affix: 'prefix' })
    expect(mod!.tier).toBeUndefined()
  })

  it('keeps the kind of a desecrated, crafted or fractured mod', () => {
    expect(diff(EXAMPLE_ITEMS.chest, change(EXAMPLE_ITEMS.chest, 'to Armour', 300)).come).toEqual(['{ Desecrated Prefix Modifier — Armour }', '+300 to Armour'])
  })

  it('changes one of two values, and takes both ranges away when one does not fit', () => {
    expect(diff(EXAMPLE_ITEMS.sword, change(EXAMPLE_ITEMS.sword, 'Fire Damage', 30)).come).toEqual(['Adds 30(27-34) to 50(41-52) Fire Damage'])
    expect(diff(EXAMPLE_ITEMS.sword, change(EXAMPLE_ITEMS.sword, 'Fire Damage', 32, 90)).come)
      .toEqual(['{ Desecrated Prefix Modifier — Damage, Elemental, Fire, Attack }', 'Adds 32 to 90 Fire Damage'])
  })

  it('handles decimals, ranges the wrong way round and lines over two lines', () => {
    expect(diff(GEAR_ITEMS.qualityRing, change(GEAR_ITEMS.qualityRing, 'Leech', 7.05)).come).toEqual(['Leech 7.05(7-7.9)% of Physical Attack Damage as Life'])
    expect(diff(GEAR_ITEMS.uniqueBelt, change(GEAR_ITEMS.uniqueBelt, 'Charm Charges', 14)).come).toEqual(['14(15-10)% reduced Charm Charges used'])
    const remnant = uniqueItem('Amulets', '{ Unique Modifier }', '20(15-25)% chance when you spawn a Remnant for it to', 'be a Power Charge Remnant instead')
    expect(diff(remnant, change(remnant, 'Remnant', 24)).come).toEqual(['24(15-25)% chance when you spawn a Remnant for it to'])
  })

  it('writes values below zero with their sign and back', () => {
    const text = change(EXAMPLE_ITEMS.gloves, 'to Chaos Resistance', -12)
    expect(text).toContain('\n-12% to Chaos Resistance')
    expect(change(text, 'to Chaos Resistance', 5)).toContain('\n+5% to Chaos Resistance')
    const ranged = uniqueItem('Rings', '{ Unique Modifier }', '-15(-20--10)% to Fire Resistance')
    expect(change(ranged, 'to Fire', -18)).toContain('-18(-20--10)% to Fire Resistance')
    expect(change(ranged, 'to Fire', -5)).toContain('\n-5% to Fire Resistance')
  })

  it('changes texts without headers', () => {
    const plain = EXAMPLE_ITEMS.chest.replace(/^\{.*\}\n/gm, '').replace(/\([\d-]+\)/g, '')
    expect(diff(plain, change(plain, 'to maximum Life', 120))).toEqual({ gone: ['+250 to maximum Life'], come: ['+120 to maximum Life'] })
    expect(diff(plain, remove(plain, 'to Strength'))).toEqual({ gone: ['+32 to Strength'], come: [] })
  })

  it('changes the values of the item itself and nothing else', () => {
    const item = read(EXAMPLE_ITEMS.sword)
    const keys = Object.fromEntries(item.values.map(({ id, numbers }) => [id, numbers.map(({ key }) => key)]))
    const text = write(item, { values: { [keys.physicalDamage![1]!]: 800, [keys.aps![0]!]: 1.2, [keys.crit![0]!]: 11 } })
    expect(diff(EXAMPLE_ITEMS.sword, text).come).toEqual(['Physical Damage: 370-800 (augmented)', 'Critical Hit Chance: 11.00% (augmented)', 'Attacks per Second: 1.20'])
    expect(parsed(text).properties).toMatchObject({ critChance: 11, attacksPerSecond: 1.2 })
  })

  it('keeps thousands separators and a decimal comma', () => {
    const chest = EXAMPLE_ITEMS.chest.replace('Armour: 1453', 'Armour: 1,453')
    const item = read(chest)
    expect(item.values[0]!.numbers[0]!.value).toBe(1453)
    expect(write(item, { values: { [item.values[0]!.numbers[0]!.key]: 2100 } })).toContain('Armour: 2,100 (augmented)')
    const flask = read(GEAR_ITEMS.uniqueManaFlask)
    expect(write(flask, { values: { [flask.values[0]!.numbers[1]!.key]: 9.5 } })).toContain('over 9,50 (augmented) Seconds')
  })

  it('adds a value the item did not have in the order of the game', () => {
    const item = read(EXAMPLE_ITEMS.chest)
    const text = write(item, { values: { [missingValue('es')!.numbers[0]!.key]: 90 } })
    expect(text).toContain('Armour: 1453 (augmented)\nEnergy Shield: 90\n--------')
    expect(parsed(text).properties).toMatchObject({ armour: 1453, energyShield: 90 })
  })

  it('takes only whole numbers where the game has no others, also for values the item did not have', () => {
    const decimalsOf = (values: EditableItem['values']) => Object.fromEntries(values.map(({ id, numbers }) => [id, numbers.map(({ decimals }) => decimals)]))
    expect(decimalsOf(read(EXAMPLE_ITEMS.sword).values)).toEqual({ physicalDamage: [0, 0], fireDamage: [0, 0], crit: [2], aps: [2] })
    expect(decimalsOf(read(GEAR_ITEMS.uniqueManaFlask).values)).toEqual({ recovery: [0, 2], charges: [0, 0] })
    expect(decimalsOf(['block', 'ar', 'ev', 'es', 'ward', 'spirit', 'chaosDamage', 'crit', 'aps', 'reload_time'].map(id => missingValue(id)!)))
      .toEqual({ block: [0], ar: [0], ev: [0], es: [0], ward: [0], spirit: [0], chaosDamage: [0, 0], crit: [2], aps: [2], reload_time: [2] })
    // A text from elsewhere keeps what it has.
    const number = read(EXAMPLE_ITEMS.chest.replace('Armour: 1453', 'Armour: 1453.5')).values[0]!.numbers[0]!
    expect([possibleValue(number, 1453.5), possibleValue(number, 1315.6)]).toEqual([1453.5, 1316])
  })

  it('is still read and the original again after every value was changed and changed back', () => {
    for (const [name, original] of ALL_ITEMS) {
      const before = read(original)
      for (const [line, { id, numbers }] of before.values.entries()) {
        for (const [at, number] of numbers.entries()) {
          const text = write(before, { values: { [number.key]: possibleValue(number, number.value * 0.75 + 0.8) } })
          const after = read(text)
          expect(after.values.map(value => value.id), `${name} ${id}`).toEqual(before.values.map(value => value.id))
          expect(after.mods.length, `${name} ${id}`).toBe(before.mods.length)
          const changed = after.values[line]!.numbers[at]!
          expect(restoreOriginal(write(after, { values: { [changed.key]: possibleValue(changed, number.value) } }), original), `${name} ${id}`).toBe(original)
        }
      }
    }
  })

  it('limits what can be entered', () => {
    const number = read(EXAMPLE_ITEMS.chest).values[0]!.numbers[0]!
    expect(possibleValue(number, -5)).toBe(0)
    expect(possibleValue(number, 1e20)).toBe(MAX_ITEM_VALUE)
    expect(possibleValue(number, Number.NaN)).toBe(number.value)
  })
})

describe('jewellery with quality', () => {
  it('takes the value the game shows and writes the one before', () => {
    const text = change(EXAMPLE_ITEMS.ring, 'to maximum Life', 132)
    expect(text).toContain('+110(100-119) to maximum Life')
    expect(text).toContain('{ Prefix Modifier "Rotund" (Tier: 2) — Life — 20% Increased }')
    expect(modOf(read(text), 'to maximum Life').parts[0]!.numbers[0]!.value).toBe(132)
  })

  it('reads every value back as it was entered, or as the nearest one below the game can show', () => {
    for (const increase of [1, 7, 10, 20, 33]) {
      const ring = EXAMPLE_ITEMS.ring.replace('— Life — 20% Increased }\n+100', `— Life — ${increase}% Increased }\n+100`)
      for (let typed = 1; typed <= 260; typed++) {
        const number = modOf(read(ring), 'to maximum Life').parts[0]!.numbers[0]!
        const shown = possibleValue(number, typed)
        expect(typed - shown).toBeGreaterThanOrEqual(0)
        expect(typed - shown).toBeLessThanOrEqual(1)
        const text = change(ring, 'to maximum Life', typed)
        expect(modOf(read(text), 'to maximum Life').parts[0]!.numbers[0]!.value).toBe(shown)
      }
    }
  })

  it('keeps the decimals that decide about rounding when the range goes', () => {
    const ring = uniqueItem('Rings', '{ Suffix Modifier "of the Remora" (Tier: 1) — Life — 20% Increased }', 'Leech 7(7-7.9)% of Physical Attack Damage as Life')
    expect(modOf(read(ring), 'Leech').parts[0]!.numbers[0]!.value).toBe(8.4)
    const text = change(ring, 'Leech', 6)
    expect(text).toContain('Leech 5.0% of')
    expect(modOf(read(text), 'Leech').parts[0]!.numbers[0]!.value).toBe(6)
  })
})

describe('removing mods', () => {
  it('takes the header with it', () => {
    expect(diff(EXAMPLE_ITEMS.chest, remove(EXAMPLE_ITEMS.chest, 'to Strength'))).toEqual({
      gone: ['{ Suffix Modifier "of the Titan" (Tier: 1) — Attribute }', '+32(31-33) to Strength'], come: []
    })
  })

  it('leaves no empty section behind', () => {
    const before = EXAMPLE_ITEMS.ring
    const text = remove(before, '+22% to Fire Resistance')
    expect(text).not.toContain('--------\n--------')
    expect(text.match(/^-{8}$/gm)).toHaveLength(before.match(/^-{8}$/gm)!.length - 1)
    const all = read(before)
    const empty = write(all, { removed: all.mods.map(({ key }) => key) })
    expect(parsed(empty)).toMatchObject({ baseType: 'Ruby Ring', mods: [] })
    expect(empty).toBe(before.slice(0, before.indexOf('\n--------\n{')))
  })

  it('takes the whole text of a mod over two lines and the explanation below it', () => {
    expect(remove(EXAMPLE_ITEMS.boots, 'Drop Blood')).not.toContain('Physical Damage')
    const text = uniqueItem('Rings', '{ Unique Modifier }', '+10 to Strength', '(Strength is good)', '{ Unique Modifier }', '+5 to Dexterity')
    expect(remove(text, 'to Strength')).toBe(uniqueItem('Rings', '{ Unique Modifier }', '+5 to Dexterity'))
  })

  it('takes the name of its affix from a magic item, which keeps its base type', () => {
    const text = remove(GEAR_ITEMS.magicAmulet, 'to Cold Resistance')
    expect(text).toContain('\nResolute Stellar Amulet\n')
    expect(parsed(text).baseType).toBe('Stellar Amulet')
    expect(parsed(remove(GEAR_ITEMS.magicAmulet, 'to Cold Resistance', 'maximum Energy Shield')).baseType).toBe('Stellar Amulet')
    expect(parsed(change(GEAR_ITEMS.magicAmulet, 'to Cold Resistance', 45)).baseType).toBe('Stellar Amulet')
  })

  it('leaves every magic item its base type, with its description, the use of a charm and a mod without a known affix', () => {
    for (const [name, text] of ALL_ITEMS.filter(([, text]) => text.includes('Rarity: Magic'))) {
      const item = read(text)
      const empty = write(item, { removed: item.mods.map(({ key }) => key) })
      expect(parsed(empty).baseType, name).toBe(parsed(text).baseType)
      expect(parsed(write(read(empty), { added: [added('Cannot be Frozen', undefined, [])] })).baseType, name).toBe(parsed(text).baseType)
    }
  })
})

describe('adding mods', () => {
  it('names prefix or suffix and the tier where they are certain', () => {
    const item = read(EXAMPLE_ITEMS.chest)
    const mod = added('#% to Chaos Resistance', 'Body Armours', [25])
    expect(mod.affix).toBe('suffix')
    expect(addedTier(mod)).toBeGreaterThan(0)
    const text = write(item, { added: [mod] })
    expect(diff(EXAMPLE_ITEMS.chest, text).come).toEqual([`{ Suffix Modifier (Tier: ${addedTier(mod)}) }`, '+25% to Chaos Resistance'])
    expect(parsed(text).mods.at(-1)).toMatchObject({ kind: 'explicit', affix: 'suffix', tier: addedTier(mod), lines: ['+25% to Chaos Resistance'] })
  })

  it('says nothing about a tier no mod has, nor about an affix nobody knows', () => {
    const item = read(EXAMPLE_ITEMS.ring)
    const rarity = added('#% increased Rarity of Items found', 'Rings', [10])
    expect(rarity.affix).toBeUndefined()
    expect(rarity.ladders).toHaveLength(2)
    expect(write(item, { added: [rarity] })).toContain('{ Explicit Modifier }\n10% increased Rarity of Items found')
    expect(write(read(EXAMPLE_ITEMS.chest), { added: [added('#% to Chaos Resistance', 'Body Armours', [900])] })).toContain('{ Suffix Modifier }\n+900% to Chaos Resistance')
  })

  it('writes values below zero as the game words them', () => {
    expect(addedText(added('#% increased Attribute Requirements', 'Body Armours', [-20]))).toBe('20% reduced Attribute Requirements')
    expect(addedText(added('#% to Chaos Resistance', undefined, [-7]))).toBe('-7% to Chaos Resistance')
  })

  it('leaves mods without all of their values out', () => {
    const mod = newAddedMod(statOf('Adds # to # Fire Damage'), 'new', 'One Hand Swords', TIERS)
    expect(mod.values).toHaveLength(2)
    expect(isComplete(mod)).toBe(false)
    expect(write(read(EXAMPLE_ITEMS.sword), { added: [{ ...mod, values: [3, undefined] }] })).toBe(EXAMPLE_ITEMS.sword)
  })

  it('gives an item without any prefix or suffix a section for them, above its description and price', () => {
    const text = write(read(GEAR_ITEMS.normalBelt), { added: [added('# to maximum Life', 'Belts', [80])] })
    expect(text).toMatch(/Has 2\(1-2\) Charm Slots\n-{8}\n\{ Prefix Modifier.*\}\n\+80 to maximum Life\n-{8}\nNote: ~b\/o 3 chaos$/)
    expect(parsed(text).mods.map(({ kind }) => kind)).toEqual(['implicit', 'implicit', 'explicit'])
    const flask = write(read(GEAR_ITEMS.normalLifeFlask), { added: [added('#% increased Recovery rate', 'Life Flasks', [50])] })
    expect(parsed(flask).mods.map(({ lines }) => lines[0])).toContain('50% increased Recovery rate')
  })

  it('is read by the stat list like a copied mod, for every mod that can be added', () => {
    for (const [itemClass, text] of [['Body Armours', EXAMPLE_ITEMS.chest], ['Rings', EXAMPLE_ITEMS.ring], ['Two Hand Swords', EXAMPLE_ITEMS.sword], ['Charms', EXAMPLE_ITEMS.charm], ['Life Flasks', GEAR_ITEMS.magicLifeFlask]] as const) {
      const item = read(text)
      const known = item.mods.length
      const unread: string[] = []
      for (const stat of addableStats(STAT_LIST.stats, itemClass, TIERS)) {
        const mod = newAddedMod(stat, 'new', itemClass, TIERS)
        if (!mod.ladders.length) continue
        const now = read(write(item, { added: [{ ...mod, values: mod.values.map((_, at) => 11 + at) }] }))
        const last = now.mods.filter(({ kind }) => kind === 'explicit').at(-1)!
        if (now.mods.length !== known + 1 || !last.parts[0]!.match) unread.push(stat.text)
      }
      expect(unread).toEqual([])
    }
  })

  it('refuses a text that would be too long instead of cutting it', () => {
    const long = `${EXAMPLE_ITEMS.chest}\n--------\n${'x'.repeat(MAX_ITEM_TEXT_LENGTH - EXAMPLE_ITEMS.chest.length - 20)}`
    expect(editItemText(read(long), { ...emptyEdit(), added: [added('#% to Chaos Resistance', 'Body Armours', [25])] })).toEqual({ ok: false, problem: 'tooLong' })
  })
})

describe('tiers while editing', () => {
  it('follow the value, without the quality of jewellery', () => {
    const { mods } = read(EXAMPLE_ITEMS.ring)
    const part = modOf({ mods } as EditableItem, 'to maximum Life').parts[0]!
    const ladders = modLadders(part.match!, 'Rings', TIERS)
    const number = part.numbers[0]!
    expect(editedTier(part, emptyEdit(), ladders)).toBe(2)
    expect(editedTier(part, { ...emptyEdit(), values: { [number.key]: 144 } }, ladders)).toBe(1)
    expect(editedText(part, { ...emptyEdit(), values: { [number.key]: 144 } })).toBe('+144 to maximum Life')
  })
})

describe('against the original', () => {
  it('is the original again when everything is like before', () => {
    const changed = change(EXAMPLE_ITEMS.chest, 'to maximum Life', 120)
    expect(restoreOriginal(change(changed, 'to maximum Life', 250), EXAMPLE_ITEMS.chest)).toBe(EXAMPLE_ITEMS.chest)
    const magic = change(GEAR_ITEMS.magicAmulet, 'to Cold Resistance', 45)
    expect(magic).not.toContain('Walrus')
    expect(restoreOriginal(change(magic, 'to Cold Resistance', 28), GEAR_ITEMS.magicAmulet)).toBe(GEAR_ITEMS.magicAmulet)
  })

  it('gives a value the decimals of the game back while another is still changed', () => {
    const own = (item: EditableItem, id: string, at = 0) => item.values.find(value => value.id === id)!.numbers[at]!.key
    const flask = read(GEAR_ITEMS.normalLifeFlask)
    const changed = read(write(flask, { values: { [own(flask, 'recovery', 1)]: 2.5, [own(flask, 'charges')]: 11 } }))
    const text = restoreOriginal(write(changed, { values: { [own(changed, 'recovery', 1)]: 3 } }), GEAR_ITEMS.normalLifeFlask)
    expect(diff(GEAR_ITEMS.normalLifeFlask, text)).toEqual({ gone: ['Consumes 10 of 75 Charges on use'], come: ['Consumes 11 of 75 Charges on use'] })
  })

  it('gives one mod its header back while another is still changed', () => {
    const twice = change(change(EXAMPLE_ITEMS.chest, 'to maximum Life', 120), 'to Strength', 5)
    const text = restoreOriginal(change(twice, 'to maximum Life', 250), EXAMPLE_ITEMS.chest)
    expect(text).toBe(change(EXAMPLE_ITEMS.chest, 'to Strength', 5))
  })

  it('is the original again when a removed mod is added with the same value', () => {
    const removed = remove(EXAMPLE_ITEMS.chest, 'to Strength')
    expect(restoreOriginal(write(read(removed), { added: [added('# to Strength', 'Body Armours', [32])] }), EXAMPLE_ITEMS.chest)).toBe(EXAMPLE_ITEMS.chest)
  })

  it('leaves everything alone that is different', () => {
    for (const text of [change(EXAMPLE_ITEMS.chest, 'to maximum Life', 230), remove(EXAMPLE_ITEMS.chest, 'to Strength')]) {
      expect(restoreOriginal(text, EXAMPLE_ITEMS.chest)).toBe(text)
    }
  })

  it('lists what is different, as the game shows it', () => {
    const text = remove(change(EXAMPLE_ITEMS.ring, 'to maximum Life', 132), 'to Chaos Resistance')
    const withMore = write(read(text), { added: [added('# to Strength', 'Rings', [20])] })
    expect(itemTextChanges(EXAMPLE_ITEMS.ring, withMore)).toEqual([
      { from: '+120 to maximum Life', to: '+132 to maximum Life' },
      { from: '+14% to Chaos Resistance' },
      { to: '+20 to Strength' }
    ])
    expect(itemTextChanges(EXAMPLE_ITEMS.ring, EXAMPLE_ITEMS.ring)).toEqual([])
    expect(itemTextChanges(GEAR_ITEMS.normalBelt, GEAR_ITEMS.normalBelt.replace('3 chaos', '5 chaos'))).toEqual([])
  })
})

describe('values that are not recalculated', () => {
  const outdated = (text: string, after: string) => outdatedValues(text, after)

  it('are named for local mods of armour and weapons', () => {
    expect(outdated(EXAMPLE_ITEMS.chest, change(EXAMPLE_ITEMS.chest, 'increased Armour', 90))).toEqual(['ar'])
    expect(outdated(EXAMPLE_ITEMS.sword, change(EXAMPLE_ITEMS.sword, 'Fire Damage', 30))).toEqual(['fireDamage'])
    expect(outdated(EXAMPLE_ITEMS.sword, remove(EXAMPLE_ITEMS.sword, 'increased Critical Hit Chance'))).toEqual(['crit'])
    expect(outdated(GEAR_ITEMS.crestShield, remove(GEAR_ITEMS.crestShield, 'to maximum Energy Shield'))).toEqual(['ar', 'es'])
  })

  it('are not named for other mods, other items, or once they were entered', () => {
    expect(outdated(EXAMPLE_ITEMS.chest, change(EXAMPLE_ITEMS.chest, 'to maximum Life', 120))).toEqual([])
    expect(outdated(EXAMPLE_ITEMS.ring, change(EXAMPLE_ITEMS.ring, 'Physical Damage', 9))).toEqual([])
    expect(outdated(GEAR_ITEMS.spiritAmulet, change(GEAR_ITEMS.spiritAmulet, 'to maximum Energy Shield', 28))).toEqual([])
    const item = read(change(EXAMPLE_ITEMS.chest, 'increased Armour', 90))
    expect(outdated(EXAMPLE_ITEMS.chest, write(item, { values: { [item.values[0]!.numbers[0]!.key]: 1500 } }))).toEqual([])
  })

  it('include requirements and what flasks do', () => {
    expect(outdated(GEAR_ITEMS.rareTarge, remove(GEAR_ITEMS.rareTarge, 'Attribute Requirements'))).toEqual(['requirements'])
    expect(outdated(GEAR_ITEMS.magicLifeFlask, change(GEAR_ITEMS.magicLifeFlask, 'Charges per use', 20))).toEqual(['charges'])
  })
})
