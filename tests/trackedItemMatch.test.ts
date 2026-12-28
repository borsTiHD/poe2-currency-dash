import { describe, expect, it } from 'vitest'
import type { TrackedItemProfile } from '~~/shared/types/poe'
import { buildTradeSearchBody } from '~~/shared/utils/tradeQuery'
import { findTrackedItemMatches } from '~~/shared/utils/trackedItemMatch'

const profiles: TrackedItemProfile[] = [
  { id: 'heavy-belt-normal', label: 'Heavy Belt (Normal)', baseType: 'Heavy Belt', rarity: 'normal', minItemLevel: 82 },
  { id: 'headhunter', label: 'Headhunter', name: 'Headhunter', rarity: 'unique' },
  { id: 'rings', baseType: 'Sapphire Ring', rarity: 'any' },
  { id: 'disabled', baseType: 'Heavy Belt', rarity: 'normal', enabled: false }
]

describe('tracked item matching', () => {
  it('finds exact base type matches and ignores disabled profiles', () => {
    const matches = findTrackedItemMatches({ baseType: ' heavy belt ', rarity: 'normal' }, profiles)
    expect(matches.map(m => [m.profile.id, m.kind])).toEqual([['heavy-belt-normal', 'exact']])
  })

  it('treats any rarity as compatible with the tracked profile', () => {
    const matches = findTrackedItemMatches({ baseType: 'Heavy Belt', rarity: 'any' }, profiles)
    expect(matches.map(m => [m.profile.id, m.kind])).toEqual([
      ['heavy-belt-normal', 'exact'],
      ['headhunter', 'possible']
    ])
  })

  it('rejects contradictory rarity', () => {
    expect(findTrackedItemMatches({ baseType: 'Heavy Belt', rarity: 'unique' }, [profiles[0]!])).toEqual([])
  })

  it('finds exact unique name match', () => {
    const matches = findTrackedItemMatches({ name: 'headhunter', rarity: 'unique' }, [profiles[1]!])
    expect(matches.map(m => [m.profile.id, m.kind])).toEqual([['headhunter', 'exact']])
  })

  it('reports possible matches when one side only specifies part of the identity', () => {
    const baseOnly = findTrackedItemMatches({ baseType: 'Heavy Belt', rarity: 'unique' }, [profiles[1]!])
    expect(baseOnly.map(m => [m.profile.id, m.kind])).toEqual([['headhunter', 'possible']])

    const nameOnlyQuery = findTrackedItemMatches({ name: 'Headhunter', rarity: 'unique' }, [profiles[0]!])
    expect(nameOnlyQuery).toEqual([])
  })

  it('rejects profiles whose max item level is below the searched minimum', () => {
    const profile = { id: 'low-ilvl', baseType: 'Heavy Belt', rarity: 'normal', maxItemLevel: 70 } as TrackedItemProfile
    expect(findTrackedItemMatches({ baseType: 'Heavy Belt', rarity: 'normal', minItemLevel: 80 }, [profile])).toEqual([])
    expect(findTrackedItemMatches({ baseType: 'Heavy Belt', rarity: 'normal', minItemLevel: 60 }, [profile])).toHaveLength(1)
  })

  it('matches any rarity profiles and sorts exact matches first', () => {
    const exact = { id: 'a-exact', baseType: 'Sapphire Ring', rarity: 'any' } as TrackedItemProfile
    const possible = { id: 'b-possible', name: 'Sapphire Ring', rarity: 'any' } as TrackedItemProfile
    const matches = findTrackedItemMatches({ baseType: 'Sapphire Ring' }, [possible, exact])
    expect(matches.map(m => [m.profile.id, m.kind])).toEqual([
      ['a-exact', 'exact'],
      ['b-possible', 'possible']
    ])
  })

  it('returns no matches when no search identity is provided', () => {
    expect(findTrackedItemMatches({}, profiles)).toEqual([])
    expect(findTrackedItemMatches({ baseType: '  ' }, profiles)).toEqual([])
  })

  it('compares items with modifiers only by the whole search', () => {
    const profile: TrackedItemProfile = { id: 'life', category: 'armour.chest', rarity: 'nonunique', stats: [{ ids: ['pseudo.pseudo_total_life'], text: 'Life', min: 100 }] }
    const query = buildTradeSearchBody({ ...profile, stats: [{ ids: ['pseudo.pseudo_total_life'], min: 100 }] }).query as Record<string, unknown>
    expect(findTrackedItemMatches({ query }, [profile])).toEqual([{ profile, kind: 'exact' }])
    expect(findTrackedItemMatches({ query: { type: 'Other' } }, [profile])).toEqual([])
    expect(findTrackedItemMatches({ baseType: 'Heavy Belt', query: { type: 'Heavy Belt' } }, [{ ...profile, baseType: 'Heavy Belt' }])).toEqual([])
  })
})
