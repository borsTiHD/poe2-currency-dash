<script setup lang="ts">
const props = defineProps<{
  columns: string[]
  labels: Record<string, string>
  /** The table has a column menu, so hiding other columns makes room. */
  hasMenu?: boolean
}>()

const { t } = useI18n()
const names = computed(() => props.columns.map(id => props.labels[id] ?? id).join(', '))
</script>

<template>
  <p
    v-if="columns.length"
    class="flex items-start gap-1.5 border-t border-default px-4 py-2 text-xs text-muted sm:px-5"
  >
    <UIcon
      name="i-lucide-columns-3"
      class="mt-0.5 size-3.5 shrink-0"
    />
    <span>
      {{ t('layout.columnsDropped', { columns: names }) }}
      <template v-if="hasMenu">{{ t('layout.columnsDroppedHint') }}</template>
    </span>
  </p>
</template>
