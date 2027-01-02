<script setup lang="ts">
import type { WornItem } from '~/composables/useGearView'

/** Entries without a place of their own in the inventory: jewels and the bench. */
defineProps<{
  title: string
  /** Name of one of them. */
  label: string
  icon: string
  entries: WornItem[]
  /** How many there can be, when that is worth knowing. */
  max?: number
  /** What holds for all of them, next to the headline. */
  note?: string
  /** Said while there are none. */
  empty?: string
  selected?: string
  flashed: string | null
  /** Ids of the items the character cannot use. */
  unusable?: Set<string>
  /** Ids of entries with something worth a look. */
  noticed?: string[]
  /** Ids of the entries that fit the search, `null` while nobody searches in them. */
  found?: Set<string> | null
}>()

defineEmits<{ pick: [entryId: string] }>()
const { t } = useI18n()
</script>

<template>
  <section class="space-y-2">
    <div class="flex flex-wrap items-baseline justify-between gap-x-3">
      <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
        {{ title }}
      </h3>
      <p
        v-if="max"
        class="text-xs text-muted tabular-nums"
      >
        {{ t('armoury.room', { count: entries.length, max }) }}
      </p>
      <p
        v-if="note"
        class="text-xs text-muted"
      >
        {{ note }}
      </p>
    </div>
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
        :unusable="unusable?.has(shown.entry.id)"
        :noticed="noticed?.includes(shown.entry.id)"
        :search="found ? found.has(shown.entry.id) ? 'item' : 'none' : undefined"
        class="size-12"
        @pick="$emit('pick', shown.entry.id)"
      />
    </div>
    <p
      v-else-if="empty"
      class="text-xs leading-5 text-muted"
    >
      {{ empty }}
    </p>
  </section>
</template>
