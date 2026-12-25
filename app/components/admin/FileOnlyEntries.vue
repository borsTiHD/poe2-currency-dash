<script setup lang="ts">
import type { AdminFileOnlyEntry } from '~~/shared/types/poe'

defineProps<{
  entries: AdminFileOnlyEntry[]
  /** Prefix of the texts for the reasons. */
  reasons: string
}>()

const { t } = useI18n()
</script>

<template>
  <div
    v-if="entries.length"
    class="space-y-2 border border-warning/40 p-3 text-xs"
  >
    <p class="font-medium text-highlighted">
      {{ t('admin.items.fileOnlyTitle') }}
    </p>
    <ul class="space-y-1 text-muted">
      <li
        v-for="entry in entries"
        :key="entry.position"
        class="wrap-anywhere"
      >
        {{ t('admin.items.fileOnlyEntry', { position: entry.position, name: entry.label ?? entry.id ?? '–' }) }}
        {{ t(`${reasons}.${entry.reason}`) }}
      </li>
    </ul>
  </div>
</template>
