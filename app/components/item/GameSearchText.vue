<script setup lang="ts">
import type { GameSearchNote } from '~/composables/useGameSearch'

/** The text for the search field of the game, how to use it and what it does differently than the search. */
defineProps<{ text: string, notes: GameSearchNote[] }>()
const { t } = useI18n()
</script>

<template>
  <div class="space-y-3">
    <p>{{ t('item.gameSearch.help') }}</p>
    <p class="border border-default bg-default p-2 font-mono text-[11px] break-all text-default select-all">
      {{ text }}
    </p>
    <slot />
    <template v-if="notes.length">
      <h4 class="font-medium text-highlighted">
        {{ t('item.gameSearch.notes') }}
      </h4>
      <ul class="space-y-2">
        <li
          v-for="note in notes"
          :key="note.id"
        >
          {{ note.text }}
          <span
            v-if="note.names.length"
            class="block break-words text-default"
          >{{ note.names.join(' · ') }}</span>
        </li>
      </ul>
    </template>
    <p>{{ t('item.gameSearch.market') }}</p>
  </div>
</template>
