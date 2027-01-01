<script setup lang="ts">
import { useGearTexts } from '~/composables/useGearTexts'
import type { GearSelection, WornItem } from '~/composables/useArmouryPage'

/** Jewels have no place in the inventory, so they are a list of any length. */
defineProps<{
  jewels: WornItem[]
  selection: GearSelection | null
  flashed: string | null
  /** Ids of entries with something worth a look. */
  noticed: string[]
  /** Ids of the entries that fit the search, `null` while nobody searches. */
  found: Set<string> | null
}>()

defineEmits<{ pick: [entryId: string] }>()
const { t } = useI18n()
const { placeName } = useGearTexts()
</script>

<template>
  <section class="space-y-2">
    <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
      {{ t('armoury.jewels') }}
    </h3>
    <div
      v-if="jewels.length"
      class="flex flex-wrap gap-1"
    >
      <ArmourySlot
        v-for="jewel in jewels"
        :key="jewel.entry.id"
        :label="placeName('jewels')"
        icon="i-lucide-gem"
        :worn="jewel"
        :selected="Boolean(selection && 'jewel' in selection && selection.jewel === jewel.entry.id)"
        :flashed="jewel.entry.id === flashed"
        :noticed="noticed.includes(jewel.entry.id)"
        :search="found ? found.has(jewel.entry.id) ? 'item' : 'none' : undefined"
        class="size-12"
        @pick="$emit('pick', jewel.entry.id)"
      />
    </div>
    <p
      v-else
      class="text-xs text-muted"
    >
      {{ t('armoury.jewelsEmpty') }}
    </p>
  </section>
</template>
