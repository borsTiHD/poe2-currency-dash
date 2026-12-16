<script setup lang="ts">
import type { ExchangeType } from '~~/shared/types/poe'
import type { RangeMode } from '~/composables/useDashboardSettings'

interface SelectOption {
  label: string
  value: string
  avatar?: { src: string, alt: string }
  description?: string
  disabled?: boolean
}

defineProps<{
  leagueOptions: Array<{ label: string, value: string }>
  typeOptions: Array<{ label: string, value: ExchangeType }>
  targetOptions: SelectOption[]
  rangeOptions: Array<{ label: string, value: RangeMode, disabled?: boolean }>
  leaguesLoading: boolean
  exchangeLoading: boolean
  exchangeFetching: boolean
  lastUpdated: string | null
  snapshotCount: number
}>()

const league = defineModel<string>('league', { required: true })
const type = defineModel<ExchangeType>('type', { required: true })
const targetId = defineModel<string>('targetId', { required: true })
const range = defineModel<RangeMode>('range', { required: true })
</script>

<template>
  <UCard :ui="{ body: 'space-y-4' }">
    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <div class="space-y-1.5">
        <label class="text-xs font-medium text-muted">League</label>
        <USelectMenu
          v-model="league"
          :items="leagueOptions"
          value-key="value"
          label-key="label"
          :loading="leaguesLoading"
          placeholder="Select league"
          searchable
          class="w-full"
        />
      </div>

      <div class="space-y-1.5">
        <label class="text-xs font-medium text-muted">Category (type)</label>
        <USelectMenu
          v-model="type"
          :items="typeOptions"
          value-key="value"
          label-key="label"
          class="w-full"
        />
      </div>

      <div class="space-y-1.5">
        <label class="text-xs font-medium text-muted">Target currency (value shown in)</label>
        <USelectMenu
          v-model="targetId"
          :items="targetOptions"
          value-key="value"
          label-key="label"
          :loading="exchangeLoading"
          placeholder="Select target currency"
          searchable
          class="w-full"
        />
      </div>

      <div class="space-y-1.5">
        <label class="text-xs font-medium text-muted">Time range</label>
        <USelect
          v-model="range"
          :items="rangeOptions"
          value-key="value"
          label-key="label"
          class="w-full"
        />
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
      <span class="inline-flex items-center gap-1.5">
        <UIcon
          name="i-lucide-database"
          class="size-3.5"
        />
        <span>Source: poe.ninja exchange API</span>
      </span>
      <span class="inline-flex items-center gap-1.5">
        <UIcon
          name="i-lucide-clock"
          class="size-3.5"
        />
        <span>Last fetch: {{ lastUpdated ?? '—' }}</span>
      </span>
      <span class="inline-flex items-center gap-1.5">
        <UIcon
          name="i-lucide-hard-drive"
          class="size-3.5"
        />
        <span>Snapshots stored: {{ snapshotCount }}</span>
      </span>
      <span
        v-if="exchangeFetching"
        class="inline-flex items-center gap-1.5 text-primary"
      >
        <UIcon
          name="i-lucide-loader-circle"
          class="size-3.5 animate-spin"
        />
        refreshing
      </span>
    </div>
  </UCard>
</template>
