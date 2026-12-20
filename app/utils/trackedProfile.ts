import type { TrackedItemProfile } from '~~/shared/types/poe'

export function trackedProfileLabel(profile: TrackedItemProfile): string {
  return profile.label?.trim()
    || (profile.name && profile.baseType ? `${profile.name} (${profile.baseType})` : profile.name ?? profile.baseType ?? profile.id)
}
