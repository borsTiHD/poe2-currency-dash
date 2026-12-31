<script setup lang="ts">
import { FlexRender, type FlexRenderHeader } from '@tanstack/vue-table'

interface TableHeader extends FlexRenderHeader {
  id: string
  column: FlexRenderHeader['column'] & { id: string, getCanSort: () => boolean, toggleSorting: () => void }
}

const props = defineProps<{
  headerGroups: Array<{ id: string, headers: TableHeader[] }>
  sorting: Array<{ id: string, desc: boolean }>
  rightAligned: ReadonlySet<string>
  /** Padding classes, the same as for the cells. */
  padding: string
  compact?: boolean
  /** Explanation per column id behind an info icon. */
  hints?: Record<string, string | undefined>
}>()

const sortedBy = (id: string) => props.sorting.find(entry => entry.id === id)

function sortIcon(id: string): string {
  const sorted = sortedBy(id)
  if (!sorted) return 'i-lucide-chevrons-up-down'
  return sorted.desc ? 'i-lucide-arrow-down' : 'i-lucide-arrow-up'
}

function ariaSort(id: string): 'ascending' | 'descending' | 'none' {
  const sorted = sortedBy(id)
  if (!sorted) return 'none'
  return sorted.desc ? 'descending' : 'ascending'
}
</script>

<template>
  <thead>
    <tr
      v-for="headerGroup in headerGroups"
      :key="headerGroup.id"
    >
      <th
        v-for="header in headerGroup.headers"
        :key="header.id"
        scope="col"
        class="border-b border-default py-2.5 font-condensed text-[11px] font-semibold tracking-[0.1em] text-muted uppercase"
        :class="[padding, rightAligned.has(header.column.id) ? 'text-right' : 'text-left', compact ? '' : 'whitespace-nowrap']"
        :aria-sort="header.column.getCanSort() ? ariaSort(header.column.id) : undefined"
      >
        <button
          v-if="header.column.getCanSort()"
          type="button"
          class="inline-flex items-center gap-1 uppercase transition-colors hover:text-highlighted"
          :class="sortedBy(header.column.id) ? 'text-highlighted' : ''"
          @click="header.column.toggleSorting()"
        >
          <FlexRender :header="header" />
          <UIcon
            v-if="!compact || sortedBy(header.column.id)"
            :name="sortIcon(header.column.id)"
            class="size-3.5 shrink-0"
            :class="sortedBy(header.column.id) ? 'text-primary' : 'text-dimmed'"
          />
        </button>
        <span
          v-else
          class="sr-only"
        >
          <FlexRender :header="header" />
        </span>
        <UTooltip
          v-if="hints?.[header.column.id]"
          :text="hints[header.column.id]"
          :delay-duration="250"
        >
          <UIcon
            name="i-lucide-info"
            class="ml-1 inline-block size-3.5 align-text-bottom text-dimmed"
          />
        </UTooltip>
      </th>
    </tr>
  </thead>
</template>
