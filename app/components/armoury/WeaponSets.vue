<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { WEAPON_SET_NAMES, type WeaponSet } from '~/utils/gearSlots'
import { compareGearStats, hasLimits, type GearStats } from '~/utils/gearStats'

/** The values in which the weapon sets differ, next to each other. */
const props = defineProps<{
  sets: Array<{ set: WeaponSet, sums: GearStats }>
  active: WeaponSet
}>()

const { t } = useI18n()
const { statCell } = useGearStatTexts()
const comparisons = computed(() => compareGearStats(props.sets.map(({ sums }) => sums)))
const columns = computed(() => props.sets.map(({ set }) => ({
  label: WEAPON_SET_NAMES[set],
  prefix: t('armoury.weaponSet'),
  current: set === props.active ? t('armoury.sums.activeSet') : undefined
})))
const rows = computed(() => comparisons.value.map(({ stat, columns }) => ({ stat, cells: columns.map(statCell) })))
</script>

<template>
  <p
    v-if="!rows.length"
    class="text-sm text-muted"
  >
    {{ t('armoury.sums.setsEqual') }}
  </p>
  <ArmouryStatTable
    v-else
    :columns="columns"
    :rows="rows"
  >
    {{ t('armoury.sums.setsHelp') }}
    <template v-if="hasLimits(comparisons)">
      {{ t('armoury.sums.setsLimits') }}
    </template>
  </ArmouryStatTable>
</template>
