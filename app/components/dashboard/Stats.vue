<script setup lang="ts">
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
        :ui="{
          root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
          body: 'p-4 sm:p-5'
        }"
      >
        <div class="flex items-start justify-between gap-3">
          <p class="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
            {{ stat.label }}
          </p>
          <div class="flex items-center gap-1">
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
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-x"
              :aria-label="`Hide ${stat.label} card`"
              class="cursor-pointer"
              @click="hideCard(stat.id)"
            />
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

    <div
      v-else
      class="rounded-lg border border-dashed border-default/80 px-4 py-8 text-center text-xs text-muted"
    >
      No cards configured. Add a currency above to show its card.
    </div>
  </div>
</template>
