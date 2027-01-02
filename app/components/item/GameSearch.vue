<script setup lang="ts">
import { useGameSearch } from '~/composables/useGameSearch'
import type { ItemEditorState } from '~/utils/itemEditor'

const props = defineProps<{ state: ItemEditorState }>()
const { t } = useI18n()
const { search, notes, lengthText, copy } = useGameSearch(() => props.state)
</script>

<template>
  <div v-if="search">
    <div class="flex gap-2">
      <UButton
        color="neutral"
        variant="outline"
        icon="i-lucide-copy"
        class="min-w-0 flex-1 justify-center"
        :disabled="search.tooLong"
        @click="copy"
      >
        {{ t('item.gameSearch.copy') }}
      </UButton>
      <!-- Opened by a click, hover cards do not open on touch screens. -->
      <UPopover :content="{ side: 'bottom', align: 'end', collisionPadding: 12 }">
        <UButton
          :color="notes.length ? 'warning' : 'neutral'"
          :variant="notes.length ? 'subtle' : 'outline'"
          :icon="notes.length ? 'i-lucide-triangle-alert' : 'i-lucide-info'"
          class="shrink-0"
          :aria-label="notes.length ? t('item.gameSearch.openNotes') : t('item.gameSearch.open')"
        />
        <template #content>
          <div class="max-h-(--reka-popover-content-available-height) w-96 max-w-[calc(100vw-1.5rem)] space-y-3 overflow-y-auto p-4 text-xs leading-5 text-muted">
            <h3 class="text-sm font-medium text-highlighted">
              {{ t('item.gameSearch.title') }}
            </h3>
            <ItemGameSearchText
              :text="search.text"
              :notes="notes"
            />
          </div>
        </template>
      </UPopover>
    </div>
    <p
      class="mt-1.5 text-xs"
      :class="search.tooLong ? 'text-warning' : 'text-dimmed'"
    >
      {{ lengthText }}
    </p>
  </div>
</template>
