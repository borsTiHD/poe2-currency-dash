<script setup lang="ts">
import type { GearCharacter } from '~/utils/gearCharacter'
import type { WeaponSet } from '~/utils/gearSlots'
import type { GearStats, ReadGear } from '~/utils/gearStats'
import type { ResistanceReadings } from '~/utils/resistances'

/** What a set gives as a whole: resistances, values and requirements, or why they cannot be shown yet. */
defineProps<{
  /** What is open or typed in at the resistances belongs to one character. */
  setId: string
  character?: GearCharacter
  weaponSet: WeaponSet
  /** Everything that is part of the sums. */
  counted: ReadGear[]
  /** `null` while the list of modifiers is missing. */
  sums: GearStats | null
  /** Without wishes. */
  wornSums: GearStats | null
  /** Weapon sets with something in them. */
  sets: Array<{ set: WeaponSet, gear: ReadGear[], sums: GearStats }>
  hasWishes: boolean
  handsConflict: boolean
  /** The list of modifiers could not be loaded. */
  failed: boolean
  league: string
  /** Of somebody else: nothing can be entered. */
  readonly?: boolean
}>()
defineEmits<{
  open: [source: ReadGear]
  retry: []
  change: [character: GearCharacter | undefined]
  match: [readings: ResistanceReadings]
  clear: []
}>()
const withWishes = defineModel<boolean>('withWishes', { required: true })
const { t } = useI18n()
</script>

<template>
  <div class="min-w-0 space-y-6">
    <template v-if="sums && wornSums">
      <ArmouryResistances
        :key="setId"
        v-model:with-wishes="withWishes"
        :character="character"
        :counted="counted"
        :sums="sums"
        :worn-sums="wornSums"
        :weapon-set="weaponSet"
        :sets="sets"
        :has-wishes="hasWishes"
        :hands-conflict="handsConflict"
        :league="league"
        :readonly="readonly"
        @change="$emit('change', $event)"
        @match="$emit('match', $event)"
        @clear="$emit('clear')"
      />
      <ArmourySums
        v-model:with-wishes="withWishes"
        :sums="sums"
        :weapon-set="weaponSet"
        :sets="sets"
        :has-wishes="hasWishes"
        :hands-conflict="handsConflict"
        @open="$emit('open', $event)"
      />
      <ArmouryNeeds
        :character="character"
        :counted="counted"
        :sums="sums"
        :weapon-set="weaponSet"
        :sets="sets"
        @open="$emit('open', $event)"
      />
    </template>
    <UAlert
      v-else-if="failed"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="t('armoury.sums.title')"
      :description="t('itemEditor.statsFailed')"
      :actions="[{ label: t('itemEditor.retry'), color: 'neutral', variant: 'outline', onClick: () => $emit('retry') }]"
    />
    <LayoutPanelLoading
      v-else
      :label="t('armoury.sums.loading')"
    />
  </div>
</template>
