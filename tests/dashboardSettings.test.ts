import { describe, expect, it } from 'vitest'
import { parseDashboardSettings } from '~/composables/useDashboardSettings'

describe('dashboard settings parsing', () => {
  it('migrates legacy flat settings into the Currency category', () => {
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
      invertRate: false,
      targetIdByType: { Currency: 'exalted' },
      selectedIdsByType: { Currency: ['bone', 'rib'] },
      statCurrencyIdsByType: { Currency: ['divine', 'chaos'] }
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
