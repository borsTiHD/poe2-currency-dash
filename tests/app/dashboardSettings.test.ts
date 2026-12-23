import { describe, expect, it } from 'vitest'
import {
  applyTargetSelection,
  chartRangeOf,
  clearTargetOverride,
  parseDashboardSettings,
  resolvePreferredTargetId,
  type TargetPreference
} from '~/composables/useDashboardSettings'

describe('dashboard settings parsing', () => {
  it('keeps short change ranges and shows them as 24h on chart pages', () => {
    expect(parseDashboardSettings(JSON.stringify({ range: '1h' })).range).toBe('1h')
    expect(parseDashboardSettings(JSON.stringify({ range: '2h' })).range).toBeUndefined()
    expect(chartRangeOf('1h')).toBe('24h')
    expect(chartRangeOf('6h')).toBe('24h')
    expect(chartRangeOf('30d')).toBe('30d')
  })

  it('ignores legacy flat selection fields while keeping scalar settings', () => {
    const parsed = parseDashboardSettings(JSON.stringify({
      league: 'Standard',
      type: 'Abyss',
      targetId: 'exalted',
      selectedIds: ['bone', 42, 'rib'],
      statCurrencyIds: ['divine', null, 'chaos'],
      range: '30d',
      logScale: true,
      invertRate: false
    }))
    expect(parsed).toEqual({
      league: 'Standard',
      type: 'Abyss',
      range: '30d',
      logScale: true,
      invertRate: false
    })
  })

  it('preserves per-category maps including explicitly empty selections', () => {
    const parsed = parseDashboardSettings(JSON.stringify({
      league: 'Standard',
      type: 'Currency',
      range: '7d',
      logScale: false,
      invertRate: true,
      targetIdByType: { Currency: 'divine', Abyss: 'bone', Invalid: 'x' },
      selectedIdsByType: { Currency: ['divine'], Abyss: [] },
      statCurrencyIdsByType: { Currency: ['divine', 1], Abyss: [] }
    }))
    expect(parsed.targetIdByType).toEqual({ Currency: 'divine', Abyss: 'bone' })
    expect(parsed.selectedIdsByType).toEqual({ Currency: ['divine'], Abyss: [] })
    expect(parsed.statCurrencyIdsByType).toEqual({ Currency: ['divine'], Abyss: [] })
  })

  it('keeps the selection over all categories next to the per-category maps', () => {
    const parsed = parseDashboardSettings(JSON.stringify({
      allCategories: true,
      percentView: true,
      allSelection: [{ type: 'Runes', id: 'iron', name: 'Iron Rune' }, { type: 'Invalid', id: 'x' }],
      allCards: 'broken'
    }))
    expect(parsed).toEqual({ allCategories: true, percentView: true, allSelection: [{ type: 'Runes', id: 'iron', name: 'Iron Rune' }] })
  })

  it('keeps a valid target amount and drops invalid ones', () => {
    expect(parseDashboardSettings(JSON.stringify({ targetAmount: 4 }))).toEqual({ targetAmount: 4 })
    expect(parseDashboardSettings(JSON.stringify({ targetAmount: 2.345 }))).toEqual({ targetAmount: 2.35 })
    expect(parseDashboardSettings(JSON.stringify({ targetAmount: 0 }))).toEqual({})
    expect(parseDashboardSettings(JSON.stringify({ targetAmount: -3 }))).toEqual({})
    expect(parseDashboardSettings(JSON.stringify({ targetAmount: 'abc' }))).toEqual({})
    expect(parseDashboardSettings(JSON.stringify({ targetAmount: 1e9 }))).toEqual({})
  })

  it('ignores invalid fields and malformed JSON', () => {
    expect(parseDashboardSettings(null)).toEqual({})
    expect(parseDashboardSettings('not json')).toEqual({})
    expect(parseDashboardSettings(JSON.stringify({
      league: 123,
      type: 'NotACategory',
      range: '5y',
      logScale: 'yes',
      invertRate: 1
    }))).toEqual({})
  })
})

describe('target preference sync', () => {
  const base: TargetPreference = { typicalTargetId: 'exalted', targetIdByType: { Abyss: 'bone' } }

  it('uses the typical target for categories without an explicit item target', () => {
    expect(resolvePreferredTargetId(base, 'Currency')).toBe('exalted')
    expect(resolvePreferredTargetId(base, 'Ritual')).toBe('exalted')
    expect(resolvePreferredTargetId(base, 'Abyss')).toBe('bone')
  })

  it('syncs a typical currency selection to all categories but keeps explicit item targets', () => {
    const next = applyTargetSelection(
      { typicalTargetId: 'exalted', targetIdByType: { Abyss: 'bone', Ritual: 'divine', Currency: 'annul' } },
      'Currency',
      'divine'
    )
    expect(next).toEqual({ typicalTargetId: 'divine', targetIdByType: { Abyss: 'bone' } })
    expect(resolvePreferredTargetId(next, 'Currency')).toBe('divine')
    expect(resolvePreferredTargetId(next, 'Ritual')).toBe('divine')
  })

  it('stores category-specific targets only for that category', () => {
    const next = applyTargetSelection(base, 'Ritual', 'omen')
    expect(next).toEqual({ typicalTargetId: 'exalted', targetIdByType: { Abyss: 'bone', Ritual: 'omen' } })
    expect(resolvePreferredTargetId(next, 'Currency')).toBe('exalted')
  })

  it('clears a category override back to the typical target', () => {
    expect(clearTargetOverride(base, 'Abyss')).toEqual({ typicalTargetId: 'exalted', targetIdByType: {} })
    expect(clearTargetOverride(base, 'Currency')).toBe(base)
  })

  it('parses only typical currencies as synced target', () => {
    expect(parseDashboardSettings(JSON.stringify({ typicalTargetId: 'chaos' })).typicalTargetId).toBe('chaos')
    expect(parseDashboardSettings(JSON.stringify({ typicalTargetId: 'annul' })).typicalTargetId).toBeUndefined()
  })
})
