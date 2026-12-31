import { describe, expect, it } from 'vitest'
import { resolveLeague } from '~/utils/leagues'

const LEAGUES = [
  { id: 'Fate', name: 'Fate' },
  { id: 'Standard', name: 'Standard' },
  { id: 'HC Runes', name: 'HC Runes', isCurrent: true },
  { id: 'Runes', name: 'Runes', isCurrent: true }
]

describe('resolveLeague', () => {
  it('keeps a known league and falls back to the current softcore league', () => {
    expect(resolveLeague('Standard', LEAGUES)).toBe('Standard')
    expect(resolveLeague('Gone', LEAGUES)).toBe('Runes')
    expect(resolveLeague(undefined, LEAGUES)).toBe('Runes')
    expect(resolveLeague('', LEAGUES.slice(0, 3))).toBe('HC Runes')
  })

  it('uses Standard while no league is marked as current, else the first one', () => {
    expect(resolveLeague('', LEAGUES.slice(0, 2))).toBe('Standard')
    expect(resolveLeague('', LEAGUES.slice(0, 1))).toBe('Fate')
  })

  it('uses the preferred league while the list is missing', () => {
    expect(resolveLeague('Runes', undefined)).toBe('Runes')
    expect(resolveLeague(undefined, [])).toBe('')
  })
})
