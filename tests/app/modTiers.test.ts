import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import tierFile from '~~/shared/data/modTiers.json'
import type { ModTierTable } from '~~/shared/utils/modTiers'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import { editorFromItem, emptyEditor, labelRow, rowLimit, splitResistances, statRow, TOTAL_TEXTS, type ItemEditorState, type ItemTotalId } from '~/utils/itemEditor'
import { parseItemText } from '~/utils/itemText'
import { isTierLimit, ownTier, rowLadders, tierClassOf, tierRange, TOTAL_TIER_STATS, withTierLimit } from '~/utils/modTiers'
import { listTradeStats, matchItemMods } from '~/utils/tradeStatMatch'
import { GEAR_ITEMS } from './gearTexts'
import { CHEST_TEXT, EXAMPLE_ITEMS } from './itemTexts'

const table = tierFile as unknown as ModTierTable
const index = buildTradeStatIndex(statFile)

function paste(text: string): ItemEditorState {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  return splitResistances(editorFromItem(result.item, matchItemMods(result.item, index)))
}

/** Tier of every row that has one. */
function tiersOf(state: ItemEditorState) {
  return Object.fromEntries(state.rows.flatMap((row) => {
    const tier = ownTier(row, rowLadders(row, tierClassOf(state), table))
    return tier ? [[row.label ?? row.text!, tier]] : []
  }))
}

describe('tiers of the pasted item', () => {
  it('shows the tiers the game names', () => {
    expect(tiersOf(paste(CHEST_TEXT))).toEqual({
      'life': 1,
      'fireResistance': 3,
      'coldResistance': 2,
      'strength': 1,
      '+188 to Armour': 5,
      '77% increased Armour': 4
    })
  })

  it('never shows another tier than the item text', () => {
    for (const text of Object.values({ ...EXAMPLE_ITEMS, ...GEAR_ITEMS })) {
      const state = paste(text)
      for (const row of state.rows) {
        const tier = ownTier(row, rowLadders(row, tierClassOf(state), table))
        if (tier && row.tier) expect([row.text ?? row.label, tier]).toEqual([row.text ?? row.label, row.tier])
      }
    }
  })

  it('takes the value before quality strengthens it', () => {
    expect(tiersOf(paste(EXAMPLE_ITEMS.ring))).toMatchObject({ 'life': 2, 'Gain 37 Life per enemy killed': 2 })
  })

  it('finds them by value without the detailed text, but not for sums of several mods', () => {
    const plain = CHEST_TEXT.split('\n').filter(line => !line.startsWith('{')).join('\n').replace(/(\d)\([\d-]+\)/g, '$1')
    expect(tiersOf(paste(plain)).life).toBe(1)
    const life = { ...labelRow('total', 'life'), value: 250 }
    const ladders = rowLadders(life, 'Body Armours', table)
    expect(ownTier(life, ladders)).toBe(1)
    expect(ownTier({ ...life, sources: ['+200 to maximum Life', '+50 to maximum Life'] }, ladders)).toBeUndefined()
    expect(ownTier({ ...life, sourceKinds: ['implicit'] }, ladders)).toBeUndefined()
    expect(ownTier({ ...life, tier: 4 }, ladders)).toBeUndefined()
    // Fits two overlapping tiers of "Adds # to #".
    const overlapping = [{ affix: 'prefix' as const, tiers: [[9, 10, 20], [1, 5, 12]] as Array<[number, number, number]> }]
    expect(ownTier({ ...life, value: 11 }, overlapping)).toBeUndefined()
    expect(ownTier({ ...life, value: 11, tier: 2 }, overlapping)).toBe(2)
  })
})

describe('tier choice', () => {
  it('sets the start of the tier at every slider position', () => {
    const row = { ...labelRow('total', 'life'), selected: false }
    const { tiers } = rowLadders(row, 'Body Armours', table)[0]!
    for (let looseness = 50; looseness <= 110; looseness += 5) {
      for (const tier of tiers) {
        const next = withTierLimit(row, tier, looseness)
        expect([next.selected, rowLimit(next, 'min', looseness), isTierLimit(next, tier, looseness)]).toEqual([true, tier[1], true])
      }
    }
  })

  it('limits stats worded the other way round from above', () => {
    const row = labelRow('total', 'life')
    const next = withTierLimit(row, [1, -20, -25], 100)
    expect([next.min, next.max]).toEqual([undefined, -20])
  })

  it('depends on item class, rarity and kind of mod', () => {
    const life = labelRow('total', 'life')
    expect(rowLadders(life, 'Gloves', table)[0]!.tiers.length).toBeLessThan(rowLadders(life, 'Body Armours', table)[0]!.tiers.length)
    for (const unknown of [undefined, 'Waystones', 'constructor']) expect(rowLadders(life, unknown, table)).toEqual([])
    expect(rowLadders(life, 'Gloves', null)).toEqual([])
    expect(rowLadders(labelRow('total', 'elementalResistance'), 'Gloves', table)).toEqual([])
    expect(rowLadders(labelRow('property', 'ar'), 'Gloves', table)).toEqual([])
    const stat = listTradeStats(statFile).find(({ text }) => text === '#% increased Rarity of Items found')!
    expect(rowLadders(statRow(stat, []), 'Rings', table).map(({ affix }) => affix)).toEqual(['prefix', 'suffix'])
    expect(rowLadders(statRow(stat, [], 'implicit'), 'Rings', table)).toEqual([])
    expect(tierClassOf({ ...emptyEditor(), category: 'armour.gloves' })).toBe('Gloves')
    expect(tierClassOf({ ...emptyEditor(), category: 'armour.gloves', rarity: 'unique' })).toBeUndefined()
    expect(tierClassOf(emptyEditor())).toBeUndefined()
  })

  it('knows the single mods behind the totals', () => {
    const used = new Set(Object.values(table.classes).flatMap(stats => Object.keys(stats)))
    for (const [id, stat] of Object.entries(TOTAL_TIER_STATS)) {
      const text = TOTAL_TEXTS[id as ItemTotalId].replace(/^\+/, '')
      expect((statFile.stats as Record<string, string[]>)[text]!.map(entry => entry.split(':')[0]), text).toContain(stat)
      expect(used.has(stat), text).toBe(true)
    }
  })

  it('writes ranges in the language of the page', () => {
    expect(tierRange([1, 7.5, 1000], 'de')).toBe('7,5–1.000')
    expect(tierRange([1, 2, 2], 'en')).toBe('2')
    expect(tierRange([1, -20, -25], 'en')).toBe('-20 … -25')
  })
})
