<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { WEAPON_SET_NAMES, type WeaponSet } from '~/utils/gearSlots'
import { compareGearStats, type GearStat, type GearStats } from '~/utils/gearStats'

/** The values in which the weapon sets differ, next to each other. */
const props = defineProps<{
  sets: Array<{ set: WeaponSet, sums: GearStats }>
  active: WeaponSet
}>()

const { t } = useI18n()
const { statName, statValue } = useGearStatTexts()
const rows = computed(() => compareGearStats(props.sets.map(({ sums }) => sums)))
const hasLimits = computed(() => rows.value.some(({ columns }) => columns.some(column => column?.limit ?? column?.parts.some(({ limit }) => limit))))

/** What a weapon set has of it. Lines without a number are only there or not. */
const cell = (stat?: GearStat) => stat ? statValue(stat, true) : '–'
</script>

<template>
  <p
    v-if="!rows.length"
    class="text-sm text-muted"
  >
    {{ t('armoury.sums.setsEqual') }}
  </p>
  <table
    v-else
    class="w-full table-fixed border-collapse text-xs sm:text-sm"
  >
    <caption class="pb-2 text-left text-xs text-muted">
      {{ t('armoury.sums.setsHelp') }}
      <template v-if="hasLimits">
        {{ t('armoury.sums.setsLimits') }}
      </template>
    </caption>
    <thead>
      <tr class="border-y border-default">
        <th
          scope="col"
          class="w-2/5 py-1.5 text-left font-medium text-muted"
        >
          {{ t('armoury.sums.value') }}
        </th>
        <th
          v-for="{ set } in sets"
          :key="set"
          scope="col"
          class="px-1 py-1.5 text-right font-condensed font-semibold"
          :class="set === active ? 'text-highlighted underline decoration-primary decoration-2 underline-offset-4' : 'text-muted'"
        >
          <span class="sr-only">{{ t('armoury.weaponSet') }}</span>
          {{ WEAPON_SET_NAMES[set] }}
          <span
            v-if="set === active"
            class="sr-only"
          >({{ t('armoury.sums.activeSet') }})</span>
        </th>
      </tr>
    </thead>
    <tbody class="divide-y divide-default">
      <tr
        v-for="{ stat, columns } in rows"
        :key="stat.key"
        class="align-top"
      >
        <th
          scope="row"
          class="py-1.5 pr-2 text-left font-normal break-words whitespace-pre-line"
        >
          {{ statName(stat) }}
        </th>
        <td
          v-for="(column, i) in columns"
          :key="i"
          class="px-1 py-1.5 text-right break-words tabular-nums"
          :class="column ? 'text-highlighted' : 'text-muted'"
        >
          {{ cell(column) }}
        </td>
      </tr>
    </tbody>
  </table>
</template>
