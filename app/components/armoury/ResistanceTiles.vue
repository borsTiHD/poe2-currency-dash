<script setup lang="ts">
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import type { ResistanceRow } from '~/utils/resistances'

/** What is left of every resistance, and how far it is from the maximum. */
const props = defineProps<{ rows: ResistanceRow[] }>()
const { resistanceName, totalText, distanceOf } = useResistanceTexts()

const facts = computed(() => props.rows.map((row) => {
  const [value = '', extra] = totalText(row)
  const distance = distanceOf(row)
  return { key: row.resistance, theme: row.resistance, label: resistanceName(row.resistance), value, extra, note: distance.text, noteClass: distance.class }
}))
</script>

<template>
  <ArmouryFactTiles :facts="facts" />
</template>
