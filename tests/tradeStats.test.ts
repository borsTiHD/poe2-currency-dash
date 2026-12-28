import { describe, expect, it } from 'vitest'
import file from '~~/shared/data/tradeStats.json'
import { buildTradeStatTable } from '~~/shared/utils/tradeStats'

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

  it('ships a complete list', () => {
    expect(Object.keys(file.stats).length).toBeGreaterThan(4000)
    expect(file.stats['# to maximum Life']).toEqual(['stat_3299347043:einr'])
    expect(file.stats['Grants Skill: Level # Blood Pool']).toEqual(['triggered_sand_disk_blood_ground:s'])
  })
})
