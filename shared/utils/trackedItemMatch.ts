import type { TrackedItemProfile } from '../types/poe'
import { buildTradeSearchBody } from './tradeQuery'
import { defaultTrackedItemRarity, trackedItemLabel } from './trackedItems'

export interface TrackedItemSearchCriteria {
  baseType?: string
  name?: string
  rarity?: string
  minItemLevel?: number
  minQuality?: number
  /** GGG Trade query of the search, finds a tracked item with exactly the same one. */
  query?: Record<string, unknown>
}

export type TrackedItemMatchKind = 'exact' | 'possible'

export interface TrackedItemMatch {
  profile: TrackedItemProfile
  kind: TrackedItemMatchKind
}

function normalize(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

function profileRarity(profile: TrackedItemProfile): string {
  return profile.rarity ?? defaultTrackedItemRarity(profile)
}

function rarityCompatible(searchRarity: string, trackedRarity: string): boolean {
  if (!searchRarity || searchRarity === 'any' || trackedRarity === 'any') return true
  return searchRarity === trackedRarity
}

export function findTrackedItemMatches(
  criteria: TrackedItemSearchCriteria,
  profiles: TrackedItemProfile[]
): TrackedItemMatch[] {
  const searchBase = normalize(criteria.baseType)
  const searchName = normalize(criteria.name)
  const searchQuery = criteria.query && JSON.stringify(criteria.query)
  if (!searchBase && !searchName && !searchQuery) return []

  const searchRarity = normalize(criteria.rarity) || 'any'
  const matches: TrackedItemMatch[] = []

  for (const profile of profiles) {
    if (profile.enabled === false) continue
    if (searchQuery && JSON.stringify(buildTradeSearchBody(profile).query) === searchQuery) {
      matches.push({ profile, kind: 'exact' })
      continue
    }
    // Values and modifiers decide the price, so other searches cannot be compared with it.
    if (profile.stats || profile.equipment) continue
    const trackedBase = normalize(profile.baseType)
    const trackedName = normalize(profile.name ?? profile.term)
    if ((!trackedBase && !trackedName) || (!searchBase && !searchName)) continue

    if (searchBase && trackedBase && searchBase !== trackedBase) continue
    if (searchName && trackedName && searchName !== trackedName) continue

    const trackedRarity = normalize(profileRarity(profile))
    if (!rarityCompatible(searchRarity, trackedRarity)) continue
    if (
      criteria.minItemLevel !== undefined
      && profile.maxItemLevel !== undefined
      && profile.maxItemLevel < criteria.minItemLevel
    ) continue

    const identitiesEqual = searchBase === trackedBase && searchName === trackedName
    matches.push({ profile, kind: identitiesEqual ? 'exact' : 'possible' })
  }

  return matches.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'exact' ? -1 : 1
    return trackedItemLabel(a.profile).localeCompare(trackedItemLabel(b.profile), 'en', { sensitivity: 'base' })
  })
}
