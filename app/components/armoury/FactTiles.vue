<script setup lang="ts">
import type { ModTheme } from '~/utils/modThemes'

/** A few numbers next to each other, large enough to read at a glance. */
defineProps<{
  facts: Array<{
    key: string
    label: string
    theme?: ModTheme
    value: string
    /** Smaller, next to the value. */
    extra?: string
    /** Below it, in words, so nobody depends on the color. */
    note?: string
    noteClass?: string
  }>
}>()
</script>

<template>
  <dl class="@container grid grid-cols-4 gap-x-2 sm:gap-x-4">
    <div
      v-for="fact in facts"
      :key="fact.key"
      class="min-w-0"
    >
      <dt class="flex items-center gap-2 text-xs @md:text-sm">
        <ItemEditorThemeIcon
          v-if="fact.theme"
          :theme="fact.theme"
          class="@max-md:hidden"
        />
        <span class="min-w-0 break-words">{{ fact.label }}</span>
      </dt>
      <dd class="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
        <span class="text-lg leading-7 font-semibold whitespace-nowrap text-highlighted @md:text-2xl @md:leading-8">{{ fact.value }}</span>
        <span
          v-if="fact.extra"
          class="text-xs text-muted @md:text-sm"
        >{{ fact.extra }}</span>
      </dd>
      <dd
        v-if="fact.note"
        class="text-[11px] leading-4 text-balance break-words @md:text-xs"
        :class="fact.noteClass ?? 'text-muted'"
      >
        {{ fact.note }}
      </dd>
    </div>
  </dl>
</template>
