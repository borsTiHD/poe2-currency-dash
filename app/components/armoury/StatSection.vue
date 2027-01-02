<script setup lang="ts">
import type { GearStat, ReadGear } from '~/utils/gearStats'

/** A group of values under a headline that opens it, because a whole character has dozens of modifiers. */
defineProps<{
  title: string
  help: string
  stats: GearStat[]
}>()
defineEmits<{ open: [source: ReadGear] }>()
</script>

<template>
  <LayoutDisclosure
    :title="title"
    :count="stats.length"
  >
    <div class="space-y-2">
      <p class="text-xs text-muted">
        {{ help }}
      </p>
      <ArmouryStatList
        :stats="stats"
        wide
        @open="$emit('open', $event)"
      />
    </div>
  </LayoutDisclosure>
</template>
