<script setup lang="ts">
import type { WornItem } from '~/composables/useArmouryPage'

/** Entries without a place of their own in the inventory: jewels and the bench. */
defineProps<{
  title: string
  /** Name of one of them. */
  label: string
  icon: string
  entries: WornItem[]
  /** Said while there are none. */
  empty: string
  selected?: string
  flashed: string | null
  /** Ids of entries with something worth a look. */
  noticed?: string[]
  /** Ids of the entries that fit the search, `null` while nobody searches in them. */
  found?: Set<string> | null
}>()

defineEmits<{ pick: [entryId: string] }>()
</script>

<template>
  <section class="space-y-2">
    <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
      {{ title }}
    </h3>
    <div
      v-if="entries.length"
      class="flex flex-wrap gap-1"
    >
      <ArmourySlot
        v-for="shown in entries"
        :key="shown.entry.id"
        :label="label"
        :icon="icon"
        :worn="shown"
        :selected="selected === shown.entry.id"
        :flashed="shown.entry.id === flashed"
        :noticed="noticed?.includes(shown.entry.id)"
        :search="found ? found.has(shown.entry.id) ? 'item' : 'none' : undefined"
        class="size-12"
        @pick="$emit('pick', shown.entry.id)"
      />
    </div>
    <p
      v-else
      class="text-xs leading-5 text-muted"
    >
      {{ empty }}
    </p>
  </section>
</template>
