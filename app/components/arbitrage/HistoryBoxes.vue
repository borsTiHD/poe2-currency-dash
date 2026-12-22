<script setup lang="ts">
import type { ArbitrageHistoryCell } from '~/utils/arbitrage'

defineProps<{
  /** Oldest first, so the newest box is on the right. */
  cells: ArbitrageHistoryCell[]
}>()

const CELL_CLASS: Record<ArbitrageHistoryCell, string> = {
  better: 'bg-success',
  worse: 'bg-error',
  usual: 'bg-(--ui-text-dimmed) opacity-45',
  none: 'border border-dashed border-accented'
}
</script>

<template>
  <span class="inline-flex shrink-0 gap-0.5">
    <span
      v-for="(cell, index) in cells"
      :key="index"
      class="block h-3 w-2 rounded-[1px]"
      :class="CELL_CLASS[cell]"
    />
  </span>
</template>
