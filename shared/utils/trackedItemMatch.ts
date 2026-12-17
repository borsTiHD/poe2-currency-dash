import type { TrackedItemProfile } from '../types/poe'

export interface TrackedItemSearchCriteria {
  baseType?: string
  name?: string
  rarity?: string
  minItemLevel?: number
  minQuality?: number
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
  return profile.rarity ?? (profile.name ? 'unique' : 'normal')
}

function rarityCompatible(searchRarity: string, trackedRarity: string): boolean {
  if (!searchRarity || searchRarity === 'any' || trackedRarity === 'any') return true
  return searchRarity === trackedRarity
}

function trackedProfileName(profile: TrackedItemProfile): string {
  return profile.label?.trim()
    || [profile.name, profile.baseType].filter(Boolean).join(' — ')
    || profile.id
}

export function findTrackedItemMatches(
  criteria: TrackedItemSearchCriteria,
  profiles: TrackedItemProfile[]
): TrackedItemMatch[] {
  const searchBase = normalize(criteria.baseType)
  const searchName = normalize(criteria.name)
  if (!searchBase && !searchName) return []

  const searchRarity = normalize(criteria.rarity) || 'any'
  const matches: TrackedItemMatch[] = []

  for (const profile of profiles) {
    if (profile.enabled === false) continue
    const trackedBase = normalize(profile.baseType)
    const trackedName = normalize(profile.name)
    if (!trackedBase && !trackedName) continue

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
    return trackedProfileName(a.profile).localeCompare(trackedProfileName(b.profile), 'en', { sensitivity: 'base' })
  })
}
