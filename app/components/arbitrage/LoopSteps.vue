<script setup lang="ts">
defineProps<{
  steps: Array<{ name: string, image?: string, amount: string, isItem: boolean }> | null
  tooltip: string
  text: string
  /** Change of the rates since the window average, shown when it is large. */
  warning?: string
  /** Short remark about the rates used. */
  note?: string
  /** Break the steps over several lines instead of keeping them on one. */
  wrap?: boolean
}>()
</script>

<template>
  <UTooltip
    v-if="steps"
    :text="tooltip"
    :ui="{ content: 'h-auto max-w-md whitespace-pre-line', text: 'whitespace-pre-line' }"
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
      <span class="flex flex-wrap items-center gap-x-1.5 text-[11px] text-dimmed">
        <span>{{ text }}</span>
        <span
          v-if="warning"
          class="inline-flex items-center gap-0.5 text-warning"
        >
          <UIcon
            name="i-lucide-triangle-alert"
            class="size-3 shrink-0"
          />
          {{ warning }}
        </span>
        <span v-if="note">{{ note }}</span>
      </span>
    </div>
  </UTooltip>
  <span v-else>{{ text }}</span>
</template>
