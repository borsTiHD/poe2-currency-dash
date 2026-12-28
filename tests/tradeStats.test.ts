import { describe, expect, it } from 'vitest'
import file from '~~/shared/data/tradeStats.json'
import { buildTradeStatTable, buildTradeStatVariants } from '~~/shared/utils/tradeStats'

describe('trade stat list', () => {
  it('groups ids by text and drops groups the explicit filter covers', () => {
    const entry = (id: string, text: string) => ({ id, text })
    expect(buildTradeStatTable({ result: [
      { id: 'pseudo', entries: [entry('pseudo.x', 'total')] },
      { id: 'explicit', entries: [entry('explicit.stat_1', '# to maximum Life')] },
      { id: 'desecrated', entries: [entry('desecrated.stat_1', '# to maximum Life'), entry('desecrated.stat_2', 'Only here')] },
      { id: 'rune', entries: [entry('rune.stat_1', '# to maximum Life'), entry('rune.stat_9', '# to maximum Life')] }
    ] })).toEqual({ '# to maximum Life': ['stat_1:er', 'stat_9:r'], 'Only here': ['stat_2:d'] })
    expect(() => buildTradeStatTable({ error: 'x' })).toThrow('Unexpected stat list')
  })

  it('collects the other wordings of the game with their values', () => {
    const wording = (string: string, condition: object, handlers: string[] = []) => ({ string, condition: [condition], index_handlers: [handlers] })
    const table = {
      '#% chance to Poison on Hit': ['stat_1:e'],
      'Gain # Life per enemy killed': ['stat_2:e'],
      'Loads an additional bolt': ['stat_3:e'],
      '#% increased Armour': ['stat_4:e'],
      '#% increased Armour (Local)': ['stat_5:e'],
      'Damage of Enemies Hitting you is Lucky': ['stat_6:e']
    }
    expect(buildTradeStatVariants(table, [[
      { English: [wording('Always [Poison|Poison] on Hit', { min: 100 }), wording('{0}% chance to [Poison|Poison] on Hit', {})] },
      { English: [wording('Gain {0} Life per enemy killed', { min: 1 }), wording('Lose {0} Life per enemy killed', { max: -1 }, ['negate'])] },
      { English: [wording('Loads an additional bolt', { min: 1, max: 1 }), wording('Loads {0} additional bolts', {})] },
      // The handler is missing for a few wordings of the export.
      { English: [wording('{0}% increased [Armour]', { min: 1 }), wording('{0}% reduced [Armour]', { max: -1 })] },
      { English: [wording('Damage of Enemies Hitting you is Lucky', { min: 1 }), wording('Damage of Enemies Hitting you is Unlucky', { max: -1 })] },
      { English: [wording('Not on GGG Trade', {})] },
      {}
    ]])).toEqual({
      '#% reduced Armour': [{ to: '#% increased Armour', negate: true }, { to: '#% increased Armour (Local)', negate: true }],
      'Always Poison on Hit': [{ to: '#% chance to Poison on Hit', value: 100 }],
      'Loads # additional bolts': [{ to: 'Loads an additional bolt' }],
      'Lose # Life per enemy killed': [{ to: 'Gain # Life per enemy killed', negate: true }]
    })
    expect(() => buildTradeStatVariants(table, [{ error: 'x' }])).toThrow('Unexpected stat descriptions')
  })

  it('ships a complete list', () => {
    expect(Object.keys(file.stats).length).toBeGreaterThan(4000)
    expect(file.stats['# to maximum Life']).toEqual(['stat_3299347043:einr'])
    expect(file.stats['Grants Skill: Level # Blood Pool']).toEqual(['triggered_sand_disk_blood_ground:s'])
    expect(Object.keys(file.variants).length).toBeGreaterThan(800)
    const targets = Object.values(file.variants).flat().map(variant => variant.to)
    expect(targets.filter(text => !Object.hasOwn(file.stats, text))).toEqual([])
  })
})
