<script setup lang="ts">
import type { GearStat, ReadGear } from '~/utils/gearStats'
import type { ModTheme } from '~/utils/modThemes'

/** Values of the gear, one block per theme. */
const props = defineProps<{ stats: GearStat[] }>()
defineEmits<{ open: [source: ReadGear] }>()
const { t } = useI18n()

const themes = computed(() => {
  const groups = new Map<ModTheme, GearStat[]>()
  for (const stat of props.stats) groups.set(stat.theme, [...groups.get(stat.theme) ?? [], stat])
  return [...groups]
})
</script>

<template>
  <div class="divide-y divide-default border-y border-default">
    <ul
      v-for="[theme, entries] in themes"
      :key="theme"
      :aria-label="t(`itemEditor.themes.${theme}`)"
      class="py-1"
    >
      <ArmouryStatRow
        v-for="stat in entries"
        :key="stat.key"
        :stat="stat"
        @open="$emit('open', $event)"
      />
    </ul>
  </div>
</template>
