<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import { TABLE_COLUMNS, type LayoutTable } from '~/utils/layoutSections'

const props = defineProps<{
  table: LayoutTable
  labels: Record<string, string>
  available?: string[]
}>()

const { t } = useI18n()
const { isColumnHidden, setColumnVisibility, hiddenColumns } = useLayoutPreferences()

const hidden = hiddenColumns(props.table)
const columns = computed<string[]>(() => TABLE_COLUMNS[props.table]
  .filter(column => !props.available || props.available.includes(column)))
const hiddenCount = computed(() => hidden.value.filter(column => columns.value.includes(column)).length)
const label = computed(() => hiddenCount.value
  ? t('layout.columnsCount', { count: hiddenCount.value })
  : t('layout.columns'))

const items = computed<DropdownMenuItem[][]>(() => [
  [
    { type: 'label', label: t('layout.columnsHint') },
    ...columns.value.map(column => ({
      label: props.labels[column] ?? column,
      type: 'checkbox' as const,
      checked: !isColumnHidden(props.table, column),
      onSelect: (event: Event) => {
        event.preventDefault()
        setColumnVisibility(props.table, column, isColumnHidden(props.table, column))
      }
    }))
  ],
  [
    {
      label: t('layout.showAllColumns'),
      icon: 'i-lucide-rotate-ccw',
      disabled: !hiddenCount.value,
      onSelect: () => {
        for (const column of columns.value) setColumnVisibility(props.table, column, true)
      }
    }
  ]
])
</script>

<template>
  <UDropdownMenu
    :items="items"
    :content="{ align: 'end' }"
    :ui="{ content: 'w-60' }"
  >
    <UButton
      icon="i-lucide-columns-3"
      color="neutral"
      :variant="hiddenCount ? 'soft' : 'ghost'"
      size="sm"
      class="shrink-0"
      :label="label"
      :aria-label="label"
    />
  </UDropdownMenu>
</template>
