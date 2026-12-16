<script setup lang="ts">
import { formatChange } from '~/utils/rates'

interface StatItem {
  id: string
  label: string
  value: string
  hint?: string
  image?: string
  sparkline?: Array<number | null>
  change?: number
}

interface CurrencyOption {
  label: string
  value: string
  avatar?: { src: string, alt: string }
}

const props = defineProps<{
  items: StatItem[]
  currencyOptions: CurrencyOption[]
}>()

const statCurrencyIds = defineModel<string[]>('statCurrencyIds', { required: true })

const availableIds = computed(() => new Set(props.currencyOptions.map(o => o.value)))

const visibleSelection = computed({
  get: () => statCurrencyIds.value.filter(id => availableIds.value.has(id)),
  set: (ids: string[]) => {
    const unavailable = statCurrencyIds.value.filter(id => !availableIds.value.has(id))
    statCurrencyIds.value = [...ids, ...unavailable]
  }
})

function hideCard(id: string) {
  statCurrencyIds.value = statCurrencyIds.value.filter(x => x !== id)
}

function changeColor(value: number | undefined): 'success' | 'error' | 'neutral' {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'neutral'
  return value > 0 ? 'success' : 'error'
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div class="space-y-0.5">
        <h2 class="text-sm font-semibold text-highlighted">
          Market cards
        </h2>
        <p class="text-xs text-muted">
          Choose the currencies shown here independently of the comparison selection.
        </p>
      </div>
      <USelectMenu
        v-model="visibleSelection"
        :items="currencyOptions"
        value-key="value"
        label-key="label"
        multiple
        searchable
        placeholder="Add currencies…"
        class="w-full sm:w-72"
      />
    </div>

    <div
      v-if="items.length"
      class="grid gap-4 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]"
    >
      <UCard
        v-for="stat in items"
        :key="stat.id"
        class="group relative isolate overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/5 dark:hover:shadow-black/35"
        :ui="{
          root: 'ring-1 ring-default/80 shadow-sm dark:shadow-black/25 bg-elevated rounded-2xl',
          body: 'relative p-4 sm:p-5 min-h-[132px] flex flex-col justify-between gap-4'
        }"
      >
        <div
          class="pointer-events-none absolute inset-0 z-0 bg-gradient-to-br from-elevated/30 via-transparent to-muted/50"
          aria-hidden="true"
        />
        <img
          v-if="stat.image"
          :src="stat.image"
          alt=""
          aria-hidden="true"
          class="pointer-events-none select-none absolute -right-3 -bottom-5 z-0 size-32 object-contain opacity-[0.14] saturate-[0.9] transition-all duration-500 group-hover:scale-105 group-hover:opacity-20 dark:opacity-[0.18] sm:size-36"
          loading="lazy"
        >

        <div class="relative z-10 flex items-start justify-between gap-2">
          <div class="min-w-0 space-y-1">
            <p class="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
              {{ stat.label }}
            </p>
            <p class="text-xl sm:text-2xl font-semibold tracking-tight text-highlighted tabular-nums">
              {{ stat.value }}
            </p>
          </div>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-x"
            :aria-label="`Hide ${stat.label} card`"
            class="shrink-0 cursor-pointer opacity-50 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            @click="hideCard(stat.id)"
          />
        </div>

        <div class="relative z-10 flex items-end justify-between gap-3">
          <div class="flex min-w-0 flex-wrap items-center gap-2">
            <UBadge
              v-if="stat.change !== undefined"
              :color="changeColor(stat.change)"
              variant="subtle"
              size="sm"
              class="tabular-nums font-medium"
            >
              {{ formatChange(stat.change) }}
            </UBadge>
            <p
              v-if="stat.hint"
              class="text-xs text-dimmed"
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

    <div
      v-else
      class="rounded-lg border border-dashed border-default/80 px-4 py-8 text-center text-xs text-muted"
    >
      No cards configured. Add a currency above to show its card.
    </div>
  </div>
</template>
