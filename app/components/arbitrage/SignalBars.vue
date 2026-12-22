<script setup lang="ts">
import type { ArbitrageLiquidity } from '~/utils/arbitrageMarket'

defineProps<{
  level: ArbitrageLiquidity
}>()

const BARS = ['h-1', 'h-1.5', 'h-2'] as const
const FILL = ['bg-error', 'bg-warning', 'bg-warning', 'bg-success'] as const
</script>

<template>
  <UIcon
    v-if="level === 0"
    name="i-lucide-ban"
    class="size-2.5 shrink-0 text-error"
  />
  <span
    v-else
    class="inline-flex h-2.5 shrink-0 items-end gap-px"
    aria-hidden="true"
  >
    <span
      v-for="(height, index) in BARS"
      :key="index"
      class="w-[3px] rounded-t-[1px]"
      :class="[height, index < level ? FILL[level] : 'bg-(--ui-text-dimmed) opacity-50']"
    />
  </span>
</template>
