import type { TrackedItemProfile, TradeItemRarity } from '~~/shared/types/poe'
import { defaultTrackedItemRarity } from '~~/shared/utils/trackedItems'

export type CorruptedChoice = 'any' | 'no' | 'yes'

/** State of the inputs; number fields are empty as `null` or `undefined`, depending on the component. */
export interface TrackedItemFormState {
  id: string
  label: string
  baseType: string
  name: string
  rarity: TradeItemRarity
  minItemLevel: number | null | undefined
  maxItemLevel: number | null | undefined
  minQuality: number | null | undefined
  corrupted: CorruptedChoice
  instantBuyout: boolean
  onlineOnly: boolean
  enabled: boolean
}

export function trackedItemToForm(profile?: TrackedItemProfile): TrackedItemFormState {
  return {
    id: profile?.id ?? '',
    label: profile?.label ?? '',
    baseType: profile?.baseType ?? '',
    name: profile?.name ?? '',
    rarity: profile?.rarity ?? defaultTrackedItemRarity(profile?.name),
    minItemLevel: profile?.minItemLevel,
    maxItemLevel: profile?.maxItemLevel,
    minQuality: profile?.minQuality,
    corrupted: profile?.corrupted === undefined ? 'any' : profile.corrupted ? 'yes' : 'no',
    instantBuyout: profile?.instantBuyout ?? true,
    onlineOnly: profile?.onlineOnly ?? true,
    enabled: profile?.enabled ?? true
  }
}

export function formToTrackedItem(form: TrackedItemFormState): TrackedItemProfile {
  const text = (value: string) => value.trim() || undefined
  return {
    id: form.id.trim(),
    label: text(form.label),
    baseType: text(form.baseType),
    name: text(form.name),
    rarity: form.rarity,
    minItemLevel: form.minItemLevel ?? undefined,
    maxItemLevel: form.maxItemLevel ?? undefined,
    minQuality: form.minQuality ?? undefined,
    corrupted: form.corrupted === 'any' ? undefined : form.corrupted === 'yes',
    instantBuyout: form.instantBuyout,
    onlineOnly: form.onlineOnly,
    enabled: form.enabled
  }
}
