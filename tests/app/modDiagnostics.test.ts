import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import { parseItemText } from '~/utils/itemText'
import { buildModReport, explainUnmatchedMod } from '~/utils/modDiagnostics'
import { buildItemSearch } from '~/utils/tradeItemSearch'
import { buildTradeStatIndex, matchItemMods } from '~/utils/tradeStatMatch'

const index = buildTradeStatIndex(statFile)

describe('explanation of mods that were not recognized', () => {
  it('names the kinds GGG lists the text for', () => {
    expect(explainUnmatchedMod({ kind: 'implicit', text: '12% increased Skill Speed' }, index)).toMatchObject({
      reason: 'otherKind', listedAs: expect.arrayContaining(['explicit', 'enchant']), similar: []
    })
  })

  it('tells a different fixed number from an unknown text', () => {
    const small = buildTradeStatIndex({ stats: { '#% increased Damage within 2m': ['stat_1:e'], '# to maximum Life': ['stat_2:e'] }, variants: {} })
    expect(explainUnmatchedMod({ kind: 'explicit', text: '10% increased Damage within 3m' }, small)).toMatchObject({ reason: 'fixedNumber', similar: ['#% increased Damage within 2m'] })
    expect(explainUnmatchedMod({ kind: 'explicit', text: '+5 to maximum Lives' }, small)).toMatchObject({ reason: 'unknown', similar: ['# to maximum Life'] })
    expect(explainUnmatchedMod({ kind: 'explicit', text: 'Grants 7 Bananas' }, small)).toMatchObject({ reason: 'unknown', similar: [] })
  })

  it('writes a report with every line of the item', () => {
    const source = ['Item Class: Charms', 'Rarity: Rare', 'Name', 'Thawing Charm', '--------', 'Item Level: 80', '--------', 'Grants Immunity to Freeze', '--------', '{ Prefix Modifier "X" (Tier: 1) }', '20(16-20)% increased Bananas', '25% increased Charges gained'].join('\n')
    const parsed = parseItemText(source)
    if (!parsed.ok) throw new Error(parsed.problem)
    const mods = matchItemMods(parsed.item, index)
    const report = buildModReport({
      item: parsed.item, mods, model: buildItemSearch(parsed.item, mods), source, appVersion: '1.2.3', listDate: '2026-12-28',
      problems: mods.unmatched.map(mod => explainUnmatchedMod(mod, index))
    })
    expect(report).toContain('app 1.2.3, modifier list 2026-12-28')
    expect(report).toContain('Not recognized (1)\n- [explicit] 20% increased Bananas: unknown')
    expect(report).toContain('- [explicit] 25% increased Charges gained -> #% increased Charges gained [explicit.stat_3196823591] = 25')
    expect(report).toContain('Skipped as description (1)\n- Grants Immunity to Freeze')
    expect(report.endsWith(source)).toBe(true)
  })
})
