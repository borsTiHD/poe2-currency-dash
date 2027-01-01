<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import type { GearStat } from '~/utils/gearStats'

/** Values of the gear in several columns next to each other: weapon sets, or before and after. */
defineProps<{
  columns: Array<{
    label: string
    /** Read before the label, when it does not say enough on its own. */
    prefix?: string
    /** Read after it; the column is marked as the current one. */
    current?: string
  }>
  /** One cell per column. */
  rows: Array<{ stat: GearStat, cells: Array<{ text: string, class?: string }> }>
}>()

const { t } = useI18n()
const { statName } = useGearStatTexts()
</script>

<template>
  <table class="w-full table-fixed border-collapse text-xs sm:text-sm">
    <caption class="pb-2 text-left text-xs text-muted">
      <slot />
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
          v-for="{ label, prefix, current } in columns"
          :key="label"
          scope="col"
          class="px-1 py-1.5 text-right font-condensed font-semibold"
          :class="current ? 'text-highlighted underline decoration-primary decoration-2 underline-offset-4' : 'text-muted'"
        >
          <span
            v-if="prefix"
            class="sr-only"
          >{{ prefix }}</span>
          {{ label }}
          <span
            v-if="current"
            class="sr-only"
          >({{ current }})</span>
        </th>
      </tr>
    </thead>
    <tbody class="divide-y divide-default">
      <tr
        v-for="{ stat, cells } in rows"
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
          v-for="(cell, i) in cells"
          :key="i"
          class="px-1 py-1.5 text-right break-words tabular-nums"
          :class="cell.class"
        >
          {{ cell.text }}
        </td>
      </tr>
    </tbody>
  </table>
</template>
