<script setup lang="ts">
import {
  FlexRender,
  createColumnHelper,
  getCoreRowModel,
  getSortedRowModel,
  useVueTable,
  type SortingState
} from '@tanstack/vue-table'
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
}

const q = ref('')
const sorting = ref<SortingState>([{ id: 'price', desc: true }])

const filteredRows = computed<Row[]>(() => {
  const term = q.value.trim().toLowerCase()
  return props.series
    .filter(s => !term || s.name.toLowerCase().includes(term) || s.id.toLowerCase().includes(term))
    .map(s => ({
      id: s.id,
      name: s.name,
      image: s.image,
      price: s.primaryValue,
      volume: s.volumePrimaryValue,
      change: s.sparklineTotalChange
    }))
})

const columnHelper = createColumnHelper<Row>()

const columns = [
  columnHelper.accessor('name', {
    header: 'Currency',
    enableSorting: true,
    sortingFn: 'alphanumeric'
  }),
  columnHelper.accessor('price', {
    header: 'Price',
    enableSorting: true,
    sortUndefined: 'last'
  }),
  columnHelper.accessor('change', {
    header: '7d change',
    enableSorting: true,
    sortUndefined: 'last'
  }),
  columnHelper.accessor('volume', {
    header: 'Volume (ref)',
    enableSorting: true,
    sortUndefined: 'last'
  })
]

const table = useVueTable({
  get data() {
    return filteredRows.value
  },
  columns,
  state: {
    get sorting() {
      return sorting.value
    }
  },
  onSortingChange: (updater) => {
    sorting.value = typeof updater === 'function' ? updater(sorting.value) : updater
  },
  getCoreRowModel: getCoreRowModel(),
  getSortedRowModel: getSortedRowModel(),
  getRowId: row => row.id
})

function changeColor(value: number | undefined): 'success' | 'error' | 'neutral' {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'neutral'
  return value > 0 ? 'success' : 'error'
}

function sortIcon(id: string): string {
  const sorted = sorting.value.find(s => s.id === id)
  if (!sorted) return 'i-lucide-chevrons-up-down'
  return sorted.desc ? 'i-lucide-arrow-down' : 'i-lucide-arrow-up'
}

function ariaSort(id: string): 'ascending' | 'descending' | 'none' {
  const sorted = sorting.value.find(s => s.id === id)
  if (!sorted) return 'none'
  return sorted.desc ? 'descending' : 'ascending'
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
            Prices expressed in {{ targetName }}. Volume is in the API reference unit.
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

    <div class="overflow-x-auto">
      <table class="min-w-full text-sm">
        <thead class="border-b border-default">
          <tr
            v-for="headerGroup in table.getHeaderGroups()"
            :key="headerGroup.id"
          >
            <th
              v-for="header in headerGroup.headers"
              :key="header.id"
              scope="col"
              class="px-4 py-3 text-left text-xs font-medium text-muted whitespace-nowrap"
              :aria-sort="ariaSort(header.column.id)"
            >
              <button
                v-if="!header.isPlaceholder && header.column.getCanSort()"
                type="button"
                class="inline-flex items-center gap-1.5 hover:text-highlighted transition-colors"
                @click="header.column.toggleSorting()"
              >
                <FlexRender
                  :render="header.column.columnDef.header"
                  :props="header.getContext()"
                />
                <UIcon
                  :name="sortIcon(header.column.id)"
                  class="size-3.5 shrink-0"
                  :class="sorting.some(s => s.id === header.column.id) ? 'text-primary' : 'text-dimmed'"
                />
              </button>
              <template v-else-if="!header.isPlaceholder">
                <FlexRender
                  :render="header.column.columnDef.header"
                  :props="header.getContext()"
                />
              </template>
            </th>
          </tr>
        </thead>

        <tbody class="divide-y divide-default">
          <tr v-if="loading">
            <td
              :colspan="table.getVisibleLeafColumns().length || 4"
              class="px-4 py-10 text-center text-sm text-muted"
            >
              <span class="inline-flex items-center gap-2">
                <UIcon
                  name="i-lucide-loader-circle"
                  class="size-4 animate-spin"
                />
                Loading…
              </span>
            </td>
          </tr>

          <tr v-else-if="table.getRowModel().rows.length === 0">
            <td
              :colspan="table.getVisibleLeafColumns().length || 4"
              class="px-4 py-10 text-center text-sm text-muted"
            >
              No currencies match the current filter.
            </td>
          </tr>

          <tr
            v-for="row in table.getRowModel().rows"
            :key="row.id"
            class="hover:bg-elevated/40 transition-colors"
          >
            <td
              v-for="cell in row.getVisibleCells()"
              :key="cell.id"
              class="px-4 py-3 whitespace-nowrap"
            >
              <template v-if="cell.column.id === 'name'">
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

              <template v-else-if="cell.column.id === 'price'">
                <span class="font-medium tabular-nums text-highlighted">{{ formatRate(row.original.price) }}</span>
                <span class="text-muted text-xs ml-1">{{ targetName }}</span>
              </template>

              <template v-else-if="cell.column.id === 'change'">
                <UBadge
                  :color="changeColor(row.original.change)"
                  variant="subtle"
                  size="sm"
                  class="tabular-nums"
                >
                  {{ formatChange(row.original.change) }}
                </UBadge>
              </template>

              <template v-else-if="cell.column.id === 'volume'">
                <span class="tabular-nums text-muted">{{ formatRate(row.original.volume) }}</span>
              </template>

              <template v-else>
                <FlexRender
                  :render="cell.column.columnDef.cell"
                  :props="cell.getContext()"
                />
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </UCard>
</template>
