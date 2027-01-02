<script setup lang="ts">
import { splitColumns } from '~/utils/columns'
import type { GearStat, ReadGear } from '~/utils/gearStats'
import type { ModTheme } from '~/utils/modThemes'

/** Values of the gear, one block per theme. */
const props = defineProps<{
  stats: GearStat[]
  /** Next to each other on wide screens, for long lists that have the whole width. */
  wide?: boolean
}>()
defineEmits<{ open: [source: ReadGear] }>()
const { t } = useI18n()

const columns = computed(() => {
  const groups = new Map<ModTheme, GearStat[]>()
  for (const stat of props.stats) groups.set(stat.theme, [...groups.get(stat.theme) ?? [], stat])
  return splitColumns([...groups], ([, stats]) => stats.length, props.wide ? 3 : 1)
})
</script>

<template>
  <div :class="wide ? 'grid gap-x-8 lg:grid-cols-3 lg:items-start' : ''">
    <div
      v-for="(themes, i) in columns"
      :key="i"
      class="min-w-0 divide-y divide-default border-default"
      :class="[i ? 'max-lg:border-b lg:border-y' : 'border-y']"
    >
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
  </div>
</template>
