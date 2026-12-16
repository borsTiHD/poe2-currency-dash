<script setup lang="ts">
interface StatItem {
  label: string
  value: string
  hint?: string
  image?: string
}

defineProps<{
  items: StatItem[]
}>()
</script>

<template>
  <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    <UCard
      v-for="stat in items"
      :key="stat.label"
      :ui="{ body: 'p-4 sm:p-4' }"
    >
      <div class="flex items-center gap-2">
        <img
          v-if="stat.image"
          :src="stat.image"
          :alt="stat.label"
          class="size-5 rounded object-contain bg-elevated/50 ring-1 ring-default"
          loading="lazy"
        >
        <p class="text-xs text-muted">
          {{ stat.label }}
        </p>
      </div>
      <p class="mt-1 text-lg font-semibold text-highlighted tabular-nums">
        {{ stat.value }}
      </p>
      <p
        v-if="stat.hint"
        class="text-[11px] text-dimmed mt-0.5"
      >
        {{ stat.hint }}
      </p>
    </UCard>
  </div>
</template>
