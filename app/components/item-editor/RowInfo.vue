<script setup lang="ts">
import type { EditorTerm } from '~/utils/itemEditor'

defineProps<{
  terms: EditorTerm[]
  /** Name of the row, for screen readers. */
  name: string
}>()
const { t } = useI18n()
const { explain } = useEditorGlossary()
</script>

<template>
  <!-- Opened by a click, hover cards do not open on touch screens. -->
  <UPopover :content="{ side: 'bottom', align: 'start', collisionPadding: 12 }">
    <UButton
      color="neutral"
      variant="ghost"
      size="xs"
      icon="i-lucide-info"
      class="-my-0.5 shrink-0 text-dimmed"
      :aria-label="t('itemEditor.glossary.openFor', { name })"
    />
    <template #content>
      <dl class="max-h-(--reka-popover-content-available-height) max-w-xs space-y-3 overflow-y-auto p-3 text-xs leading-5 sm:max-w-sm">
        <div
          v-for="term in terms.map(explain)"
          :key="term.id"
        >
          <dt class="text-sm font-medium text-highlighted first-letter:uppercase">
            {{ term.name }}
          </dt>
          <dd class="text-muted">
            {{ term.text }}
          </dd>
        </div>
      </dl>
    </template>
  </UPopover>
</template>
