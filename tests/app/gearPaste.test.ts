import { describe, expect, it } from 'vitest'
import { QUICK_PICK_CURRENCY_IDS } from '~~/shared/types/constants'
import { costCurrencies, costCurrency } from '~/utils/gearCosts'
import { gearItemName, planGearPaste } from '~/utils/gearPaste'
import type { GearPlace } from '~/utils/gearSlots'
import { createGearEntry, createGearSet, MAX_GEAR_JEWELS, putEntry, type GearSet } from '~/utils/gearStore'
import { parseItemText } from '~/utils/itemText'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const wear = (...items: Array<[GearPlace, string]>): GearSet => items.reduce((set, [place, text]) => putEntry(set, place, createGearEntry(text)), createGearSet())

describe('pasting gear', () => {
  it('puts a whole character on without asking', () => {
    let set = createGearSet()
    const gear = [
      EXAMPLE_ITEMS.helmet, EXAMPLE_ITEMS.chest, EXAMPLE_ITEMS.gloves, EXAMPLE_ITEMS.boots, GEAR_ITEMS.rareBelt, GEAR_ITEMS.anointedAmulet,
      GEAR_ITEMS.qualityRing, EXAMPLE_ITEMS.ring, EXAMPLE_ITEMS.sword, GEAR_ITEMS.magicLifeFlask, GEAR_ITEMS.uniqueManaFlask, EXAMPLE_ITEMS.charm,
      GEAR_ITEMS.rareJewel, GEAR_ITEMS.affinityJewel
    ]
    for (const text of gear) {
      const plan = planGearPaste(set, text)
      if (plan.kind !== 'put') throw new Error(plan.kind)
      set = putEntry(set, plan.place, createGearEntry(plan.text))
    }
    expect(Object.keys(set.slots).sort()).toEqual(['amulet', 'belt', 'body', 'boots', 'charm1', 'gloves', 'helmet', 'lifeFlask', 'main1', 'manaFlask', 'ring1', 'ring2'])
    expect(set.jewels).toHaveLength(2)
  })

  it('asks when the slot is taken, and does not add the same item twice on its own', () => {
    const set = wear(['belt', GEAR_ITEMS.rareBelt], ['ring1', GEAR_ITEMS.qualityRing], ['main2', GEAR_ITEMS.talisman])
    expect(planGearPaste(set, GEAR_ITEMS.uniqueBelt)).toMatchObject({ kind: 'compare', slot: 'belt', options: ['belt'], text: GEAR_ITEMS.uniqueBelt })
    expect(planGearPaste(set, EXAMPLE_ITEMS.ring, 'ring1')).toMatchObject({ kind: 'compare', slot: 'ring1' })
    expect(planGearPaste(set, GEAR_ITEMS.qualityRing)).toMatchObject({ kind: 'same', place: 'ring1', entryId: set.slots.ring1!.id, free: 'ring2' })
    expect(planGearPaste(set, GEAR_ITEMS.talisman)).toMatchObject({ kind: 'same', place: 'main2', free: 'main1' })
    expect(planGearPaste(set, GEAR_ITEMS.rareBelt)).not.toHaveProperty('free')
  })

  it('takes two swords of the same unique, one for each hand', () => {
    const one = wear(['main1', TWIN_SWORDS.first])
    expect(planGearPaste(one, TWIN_SWORDS.second)).toMatchObject({ kind: 'put', place: 'off1' })
    expect(planGearPaste(one, TWIN_SWORDS.second, 'main1')).toMatchObject({ kind: 'compare', slot: 'main1' })
    expect(planGearPaste(one, TWIN_SWORDS.first)).toMatchObject({ kind: 'same', place: 'main1', free: 'off1' })
    expect(planGearPaste(wear(['main1', GEAR_ITEMS.talisman]), TWIN_SWORDS.second)).toMatchObject({ kind: 'compare', slot: 'main1' })
    const wish = { ...createGearSet(), slots: { main1: { id: 'w', source: { kind: 'wish' as const, search: '#search' }, addedAt: 1 } } }
    expect(planGearPaste(wish, TWIN_SWORDS.second)).toMatchObject({ kind: 'compare', slot: 'main1' })
  })

  it('puts a second one of the same item into the free slot that was clicked', () => {
    const set = wear(['ring1', GEAR_ITEMS.qualityRing], ['charm1', EXAMPLE_ITEMS.charm], ['main1', TWIN_SWORDS.first])
    expect(planGearPaste(set, GEAR_ITEMS.qualityRing, 'ring2')).toMatchObject({ kind: 'put', place: 'ring2' })
    expect(planGearPaste(set, EXAMPLE_ITEMS.charm, 'charm3')).toMatchObject({ kind: 'put', place: 'charm3' })
    expect(planGearPaste(set, TWIN_SWORDS.first, 'off1')).toMatchObject({ kind: 'put', place: 'off1' })
    expect(planGearPaste(set, GEAR_ITEMS.qualityRing, 'ring1')).toMatchObject({ kind: 'same', place: 'ring1' })
    expect(planGearPaste(set, GEAR_ITEMS.qualityRing, 'helmet')).toMatchObject({ kind: 'same', place: 'ring1' })
  })

  it('offers a second jewel only while there is room', () => {
    const jewel = createGearEntry(GEAR_ITEMS.rareJewel)
    const jewels = (count: number) => ({ ...createGearSet(), jewels: [jewel, ...Array.from({ length: count - 1 }, () => createGearEntry('x'))] })
    expect(planGearPaste(jewels(1), GEAR_ITEMS.rareJewel)).toMatchObject({ kind: 'same', entryId: jewel.id, free: 'jewels' })
    expect(planGearPaste(jewels(MAX_GEAR_JEWELS), GEAR_ITEMS.rareJewel)).not.toHaveProperty('free')
  })

  it('explains what it does not take', () => {
    const set = createGearSet()
    expect(planGearPaste(set, ' \n ')).toEqual({ kind: 'empty' })
    expect(planGearPaste(set, 'hello')).toEqual({ kind: 'problem', problem: 'unknown' })
    expect(planGearPaste(set, 'https://www.pathofexile.com/trade2/search/poe2/Standard/abc')).toEqual({ kind: 'problem', problem: 'tradeLink' })
    expect(planGearPaste(set, 'Item Class: Waystones\nRarity: Normal\nWaystone (Tier 15)\n--------\nItem Level: 80')).toEqual({ kind: 'problem', problem: 'notGear', itemClass: 'Waystones' })
    expect(planGearPaste(set, 'Rarity: Normal\nHeavy Belt\n--------\nItem Level: 80')).toEqual({ kind: 'problem', problem: 'unknown' })
    const full = { ...set, jewels: Array.from({ length: MAX_GEAR_JEWELS }, () => createGearEntry('x')) }
    expect(planGearPaste(full, GEAR_ITEMS.rareJewel)).toEqual({ kind: 'problem', problem: 'jewelsFull' })
  })

  it('names items like the game', () => {
    const nameOf = (text: string) => {
      const result = parseItemText(text)
      return result.ok ? gearItemName(result.item) : ''
    }
    expect([GEAR_ITEMS.qualityRing, GEAR_ITEMS.magicTarge, GEAR_ITEMS.normalBelt].map(nameOf)).toEqual(['Oblivion Knot', 'Legend\'s Mammoth Targe', 'Heavy Belt'])
  })
})

describe('currencies of the cost', () => {
  it('names the usual ones and keeps others as they are', () => {
    const usual = costCurrencies()
    expect(usual.slice(0, 3).map(({ id }) => id)).toEqual(['divine', 'exalted', 'chaos'])
    expect(usual.map(({ id }) => id).sort()).toEqual([...QUICK_PICK_CURRENCY_IDS].sort())
    expect(usual.every(({ id, name, image }) => name !== id && image)).toBe(true)
    expect(costCurrencies('aug')).toHaveLength(usual.length)
    expect(costCurrencies('gcp').at(-1)).toEqual({ id: 'gcp', name: 'gcp' })
    expect(costCurrency('constructor')).toEqual({ id: 'constructor', name: 'constructor' })
  })
})
