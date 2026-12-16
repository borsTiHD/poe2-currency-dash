<script setup lang="ts">
interface StatItem {
  label: string
  value: string
  hint?: string
  image?: string
  sparkline?: Array<number | null>
  change?: number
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
      :ui="{
        root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
        body: 'p-4 sm:p-5'
      }"
    >
      <div class="flex items-start justify-between gap-3">
        <p class="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
          {{ stat.label }}
        </p>
        <div
          v-if="stat.image"
          class="flex size-8 items-center justify-center rounded-md bg-muted/60 ring-1 ring-default/70"
        >
          <img
            :src="stat.image"
            :alt="stat.label"
            class="size-5 object-contain"
            loading="lazy"
          >
        </div>
      </div>

      <div class="mt-3 flex items-end justify-between gap-3">
        <div class="min-w-0">
          <p class="text-xl sm:text-2xl font-semibold tracking-tight text-highlighted tabular-nums">
            {{ stat.value }}
          </p>
          <p
            v-if="stat.hint"
            class="mt-1.5 text-xs text-dimmed"
          >
            {{ stat.hint }}
          </p>
        </div>

        <DashboardSparkline
          v-if="stat.sparkline?.length"
          :values="stat.sparkline"
          :positive="(stat.change ?? 0) >= 0"
          :width="88"
          :height="32"
          class="shrink-0 opacity-90"
        />
      </div>
    </UCard>
  </div>
</template>
