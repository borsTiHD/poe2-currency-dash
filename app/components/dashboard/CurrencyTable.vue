<script setup lang="ts">
import type { CurrencySeries } from '~~/shared/types/poe'
import { formatChange, formatRate } from '~/utils/rates'

const props = defineProps<{
  series: CurrencySeries[]
  targetName: string
  loading?: boolean
}>()

type Row = {
  id: string
  name: string
  image?: string
  price: number
  volume?: number
  change?: number
  selected: boolean
}

const q = ref('')

const rows = computed<Row[]>(() => {
  const term = q.value.trim().toLowerCase()
  return props.series
    .filter(s => !term || s.name.toLowerCase().includes(term) || s.id.toLowerCase().includes(term))
    .map(s => ({
      id: s.id,
      name: s.name,
      image: s.image,
      price: s.primaryValue,
      volume: s.volumePrimaryValue,
      change: s.sparklineTotalChange,
      selected: true
    }))
})

const columns = [
  { accessorKey: 'name', header: 'Currency' },
  { accessorKey: 'price', header: 'Price' },
  { accessorKey: 'change', header: '7d change' },
  { accessorKey: 'volume', header: 'Volume (ref)' }
]

function changeColor(value: number | undefined): 'success' | 'error' | 'neutral' {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'neutral'
  return value > 0 ? 'success' : 'error'
}
</script>

<template>
  <UCard :ui="{ body: 'p-0 sm:p-0', header: 'px-4 py-3 sm:px-5' }">
    <template #header>
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 class="text-sm font-semibold text-highlighted">
            Selected currencies
          </h3>
          <p class="text-xs text-muted mt-0.5">
            Prices expressed in {{ targetName }}.
          </p>
        </div>
        <UInput
          v-model="q"
          icon="i-lucide-search"
          placeholder="Filter…"
          size="sm"
          class="w-full sm:w-56"
        />
      </div>
    </template>

    <UTable
      :data="rows"
      :columns="columns"
      :loading="loading"
      :ui="{ th: 'whitespace-nowrap', td: 'whitespace-nowrap' }"
    >
      <template #name-cell="{ row }">
        <div class="flex items-center gap-2.5 min-w-0">
          <img
            v-if="row.original.image"
            :src="row.original.image"
            :alt="row.original.name"
            class="size-6 rounded object-contain bg-elevated/50 ring-1 ring-default"
            loading="lazy"
          >
          <div
            v-else
            class="size-6 rounded bg-elevated ring-1 ring-default"
          />
          <div class="min-w-0">
            <p class="text-sm text-highlighted truncate">
              {{ row.original.name }}
            </p>
            <p class="text-[11px] text-dimmed font-mono truncate">
              {{ row.original.id }}
            </p>
          </div>
        </div>
      </template>

      <template #price-cell="{ row }">
        <span class="font-medium tabular-nums text-highlighted">{{ formatRate(row.original.price) }}</span>
        <span class="text-muted text-xs ml-1">{{ targetName }}</span>
      </template>

      <template #change-cell="{ row }">
        <UBadge
          :color="changeColor(row.original.change)"
          variant="subtle"
          size="sm"
          class="tabular-nums"
        >
          {{ formatChange(row.original.change) }}
        </UBadge>
      </template>

      <template #volume-cell="{ row }">
        <span class="tabular-nums text-muted">{{ formatRate(row.original.volume) }}</span>
      </template>

      <template #empty>
        <div class="py-10 text-center">
          <p class="text-sm text-muted">
            No currencies match the current filter.
          </p>
        </div>
      </template>
    </UTable>
  </UCard>
</template>
