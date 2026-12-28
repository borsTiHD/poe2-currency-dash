import { describe, expect, it } from 'vitest'
import tierFile from '~~/shared/data/modTiers.json'
import statFile from '~~/shared/data/tradeStats.json'
import { buildModTiers, TIER_ITEM_CLASSES, tiersByStat, type ModTierTable, type RepoeMod } from '~~/shared/utils/modTiers'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'

const index = buildTradeStatIndex({
  stats: {
    '# to maximum Life': ['stat_1:eir'],
    '#% increased Armour (Local)': ['stat_2:e'],
    '#% increased Armour': ['stat_3:e'],
    'Adds # to # Fire Damage': ['stat_4:e'],
    '#% increased Attribute Requirements': ['stat_5:e'],
    '#% increased Rarity of Items found': ['stat_6:e'],
    'Loads an additional bolt': ['stat_7:e'],
    '# to Spirit': ['stat_8:i']
  },
  variants: {
    '#% reduced Attribute Requirements': [{ to: '#% increased Attribute Requirements', negate: true }],
    'Loads # additional bolts': [{ to: 'Loads an additional bolt' }]
  }
})
const mod = (level: number, text: string, stat = 'some_stat'): RepoeMod => ({ required_level: level, text, stats: [{ id: stat }] })

function build(mods: Record<string, RepoeMod>, families: { prefix?: Record<string, string[]>, suffix?: Record<string, string[]> }, itemClass = 'Rings') {
  const groups = Object.fromEntries(Object.entries(families).map(([affix, entries]) =>
    [affix, Object.fromEntries(Object.entries(entries).map(([name, ids]) => [name, Object.fromEntries(ids.map(id => [id, 1]))]))]))
  const { table, unlisted } = buildModTiers(mods, { [itemClass]: { tags: { mods: groups } } }, index)
  return { tiers: tiersByStat(table), unlisted }
}

describe('mod tiers', () => {
  it('counts from the best tier like the game', () => {
    const { tiers } = build({ a: mod(1, '+(10-19) to maximum Life'), b: mod(6, '+(20-29) to [Resource|maximum Life]') }, { prefix: { Life: ['a', 'b'] } })
    expect(tiers).toEqual({ 'Rings stat_1': [{ affix: 'prefix', tiers: [[6, 20, 29], [1, 10, 19]] }] })
  })

  it('compares ranges by their mean and reduced values with the sign GGG lists', () => {
    const { tiers } = build({ a: mod(1, 'Adds (5-8) to (10-12) Fire Damage'), b: mod(1, '(10-15)% reduced Attribute Requirements'), c: mod(2, '(20-25)% reduced Attribute Requirements') },
      { prefix: { Fire: ['a'] }, suffix: { Requirements: ['b', 'c'] } })
    expect(tiers['Rings stat_4']![0]!.tiers).toEqual([[1, 7.5, 10]])
    expect(tiers['Rings stat_5']![0]!.tiers).toEqual([[2, -20, -25], [1, -10, -15]])
  })

  it('tells local from global stats and reads "an additional" as 1', () => {
    const { tiers } = build({ a: mod(1, '(15-26)% increased Armour', 'local_armour_+%'), b: mod(9, 'Loads an additional bolt'), c: mod(80, 'Loads 2 additional bolts') },
      { prefix: { Armour: ['a'] }, suffix: { Bolts: ['b', 'c'] } })
    expect(Object.keys(tiers)).toEqual(['Rings stat_2', 'Rings stat_7'])
    expect(tiers['Rings stat_7']![0]!.tiers).toEqual([[80, 2, 2], [9, 1, 1]])
  })

  it('uses mods with several stats only where no mod has the stat alone', () => {
    const { tiers } = build({ a: mod(1, '(15-26)% increased Armour\n+(3-5) to maximum Life', 'local_armour'), b: mod(1, '+(10-19) to maximum Life') }, { prefix: { Both: ['a'], Life: ['b'] } })
    expect(tiers['Rings stat_1']![0]!.tiers).toEqual([[1, 10, 19]])
    expect(tiers['Rings stat_2']![0]!.tiers).toEqual([[1, 15, 26]])
  })

  it('keeps the ladders of prefixes and suffixes with the same text apart', () => {
    const { tiers } = build({ a: mod(10, '(8-11)% increased Rarity of Items found'), b: mod(3, '(6-10)% increased Rarity of Items found') }, { prefix: { Rarity: ['a'] }, suffix: { Rarity: ['b'] } })
    expect(tiers['Rings stat_6']!.map(({ affix }) => affix)).toEqual(['prefix', 'suffix'])
  })

  it('reports mods GGG cannot search and leaves out other item classes', () => {
    const { tiers, unlisted } = build({ a: mod(1, 'Something new'), b: mod(1, '+5 to Spirit') }, { prefix: { New: ['a'], Spirit: ['b'] } })
    expect(tiers).toEqual({})
    expect(unlisted).toHaveLength(2)
    expect(build({ a: mod(1, '+5 to maximum Life') }, { prefix: { Life: ['a'] } }, 'Waystones').tiers).toEqual({})
  })
})

describe('committed tiers', () => {
  const table = tierFile as unknown as ModTierTable

  it('covers the item classes with valid, falling tiers', () => {
    const known = new Set(Object.values(statFile.stats).flat().map(stat => stat.split(':')[0]))
    expect(Object.keys(table.classes).length).toBeGreaterThan(30)
    for (const [itemClass, stats] of Object.entries(table.classes)) {
      expect(TIER_ITEM_CLASSES).toContain(itemClass)
      expect(Object.keys(stats).filter(stat => !known.has(stat))).toEqual([])
      expect(Object.values(stats).flat().every(at => table.ladders[at])).toBe(true)
    }
    for (const { tiers } of table.ladders) {
      expect(tiers.length).toBeGreaterThan(0)
      for (const [at, [level, weakest, strongest]] of tiers.entries()) {
        expect(Math.abs(strongest)).toBeGreaterThanOrEqual(Math.abs(weakest))
        const previous = tiers[at - 1]
        if (previous) expect([previous[0] >= level, Math.abs(previous[1]) >= Math.abs(weakest)]).toEqual([true, true])
      }
    }
  })
})
