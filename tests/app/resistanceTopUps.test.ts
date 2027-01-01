import { describe, expect, it } from 'vitest'
import tierFile from '~~/shared/data/modTiers.json'
import type { ModTierTable } from '~~/shared/utils/modTiers'
import { buildGearStats, countedGear, readGearSet } from '~/utils/gearStats'
import type { GearSet } from '~/utils/gearStore'
import { buildEditorQuery } from '~/utils/itemEditor'
import { findTopUps, replaceablePlaces, replacementFor } from '~/utils/resistanceTopUps'
import { buildResistances } from '~/utils/resistances'
import { gearOf, STAT_LIST, uniqueItem } from './gearSets'

const TABLE = tierFile as unknown as ModTierTable
/** Rare ring; the header of each mod says what it is. */
const rare = (mods: string[], { rarity = 'Rare', itemLevel = 80, end = '' } = {}) =>
  `Item Class: Rings\nRarity: ${rarity}\nTest Loop\nSapphire Ring\n--------\nItem Level: ${itemLevel}\n--------\n${mods.join('\n')}${end && `\n--------\n${end}`}`
const suffix = (text: string, tier: number, kind = '') => `{ ${kind}Suffix Modifier "of Test" (Tier: ${tier}) }\n${text}`
const LIFE = '{ Prefix Modifier "Test" (Tier: 1) — Life }\n+100 to maximum Life'
const FIRE_LOW = suffix('+12(11-15)% to Fire Resistance', 7)
const COLD_TOP = suffix('+38(36-40)% to Cold Resistance', 2)
const STRENGTH = suffix('+20 to Strength', 3)

const countedOf = (set: GearSet) => countedGear(readGearSet(set, STAT_LIST), 1)
function topUps(text: string) {
  const counted = countedOf(gearOf({ ring1: text }))
  const { free, low, unclear } = findTopUps(counted, buildResistances(buildGearStats(counted)).rows, TABLE)
  return {
    free: free.map(({ count, options }) => [count, ...options.map(({ resistance, upTo }) => `${resistance} ${upTo}`)]),
    low: low.map(({ resistance, value, tier, bestTier, upTo }) => `${resistance} ${value} T${tier} > T${bestTier} ${upTo}`),
    unclear: unclear.length
  }
}

describe('items with room for more', () => {
  it('names free suffixes with what is missing and not there yet', () => {
    // Level 80 reaches T2 (from level 71), T1 needs level 82.
    expect(topUps(rare([LIFE, COLD_TOP]))).toEqual({ free: [[2, 'fire 40', 'lightning 40']], low: [], unclear: 0 })
    expect(topUps(rare([LIFE, COLD_TOP], { itemLevel: 82 })).free).toEqual([[2, 'fire 45', 'lightning 45']])
    expect(topUps(rare([LIFE, COLD_TOP], { rarity: 'Magic' })).free).toEqual([])
  })

  it('names low tiers, compared with the best one the item level allows', () => {
    expect(topUps(rare([FIRE_LOW, COLD_TOP, STRENGTH]))).toEqual({ free: [], low: ['fire 12 T7 > T2 40'], unclear: 0 })
    // Level 24 allows T6 at best, one step above T7.
    expect(topUps(rare([FIRE_LOW, COLD_TOP, STRENGTH], { itemLevel: 24 })).low).toEqual([])
  })

  it('leaves out what cannot be changed', () => {
    for (const end of ['Corrupted', 'Mirrored', 'Sanctified']) expect(topUps(rare([FIRE_LOW], { end }))).toEqual({ free: [], low: [], unclear: 0 })
    expect(topUps(rare([suffix('+12(11-15)% to Fire Resistance', 7, 'Fractured ')])).low).toEqual([])
    expect(topUps(uniqueItem('Rings', '+12% to Fire Resistance'))).toEqual({ free: [], low: [], unclear: 0 })
  })

  it('claims nothing when the text does not tell prefixes from suffixes', () => {
    expect(topUps(rare(['+100 to maximum Life', '+12% to Fire Resistance']))).toEqual({ free: [], low: [], unclear: 1 })
    expect(topUps(rare([LIFE, FIRE_LOW, '{ Implicit Modifier }\n-1 Suffix Modifier allowed (implicit)'])).unclear).toBe(1)
  })

  it('counts crafted and desecrated suffixes, too', () => {
    expect(topUps(rare([suffix('+20 to Strength', 3, 'Crafted '), suffix('+20 to Dexterity', 3, 'Desecrated '), COLD_TOP])).free).toEqual([])
  })

  it('has nothing to say at the maximum', () => {
    const counted = countedOf(gearOf({ ring1: rare([COLD_TOP]), belt: uniqueItem('Belts', '+200% to all Elemental Resistances') }))
    expect(findTopUps(counted, buildResistances(buildGearStats(counted)).rows, TABLE)).toEqual({ free: [], low: [], unclear: [] })
  })
})

describe('another item', () => {
  // Without the ring: fire 130 + 10 - 60 = 80, cold 100 + 10 - 60 = 50, lightning 60 + 10 - 60 = 10.
  const counted = countedOf(gearOf({ ring1: rare([COLD_TOP]), belt: uniqueItem('Belts', '+130% to Fire Resistance', '+100% to Cold Resistance', '+60% to Lightning Resistance') }))

  it('asks for what is missing without the present item', () => {
    const { current, needs, isMuch, search } = replacementFor('ring1', counted, undefined, TABLE)
    expect(current?.place).toBe('ring1')
    expect(needs).toEqual({ cold: 25, lightning: 65 })
    expect(isMuch).toBe(true)
    expect(JSON.stringify(buildEditorQuery(search!))).toMatch(/accessory\.ring.*"min":25.*"min":65|"min":25.*"min":65.*accessory\.ring/)
  })

  it('counts what the visitor entered for the passive tree', () => {
    const { needs, isMuch } = replacementFor('ring1', counted, { rest: { lightning: 30, cold: 40 } }, TABLE)
    expect(needs).toEqual({ lightning: 35 })
    expect(isMuch).toBe(false)
    expect(replacementFor('ring1', counted, { rest: { lightning: 65, cold: 40 } }, TABLE)).toMatchObject({ needs: {}, search: null })
  })

  it('asks for everything that is missing in an empty slot', () => {
    expect(replacementFor('boots', counted, undefined, TABLE)).toMatchObject({ current: undefined, needs: { lightning: 65 } })
  })

  it('offers only slots whose items can have resistances', () => {
    expect(replaceablePlaces(counted, 1, TABLE)).toEqual(['helmet', 'body', 'gloves', 'boots', 'belt', 'amulet', 'ring1', 'ring2'])
    expect(replaceablePlaces(countedOf(gearOf({ off1: uniqueItem('Bucklers', '+5% to Fire Resistance') })), 1, TABLE)).toContain('off1')
  })
})
