<script setup lang="ts">
defineProps<{
  steps: Array<{ name: string, image?: string, amount: string, isItem: boolean }> | null
  tooltip: string
  text: string
  /** Break the steps over several lines instead of keeping them on one. */
  wrap?: boolean
}>()
</script>

<template>
  <UTooltip
    v-if="steps"
    :text="tooltip"
    :ui="{ content: 'h-auto whitespace-pre-line', text: 'whitespace-pre-line' }"
  >
    <div class="flex cursor-help flex-col gap-0.5">
      <div
        class="flex items-center gap-1"
        :class="wrap ? 'flex-wrap' : ''"
      >
        <template
          v-for="(step, index) in steps"
          :key="index"
        >
          <UIcon
            v-if="index > 0"
            name="i-lucide-arrow-right"
            class="size-3 shrink-0 text-dimmed"
          />
          <span
            class="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap tabular-nums"
            :class="step.isItem ? 'text-default' : 'text-muted'"
          >
            <img
              v-if="step.image"
              :src="step.image"
              :alt="step.name"
              class="size-4 max-w-none object-contain"
            >
            <span
              v-else
              class="max-w-16 truncate"
            >{{ step.name }}</span>
            {{ step.amount }}
          </span>
        </template>
      </div>
      <span class="text-[11px] text-dimmed">{{ text }}</span>
    </div>
  </UTooltip>
  <span v-else>{{ text }}</span>
</template>
