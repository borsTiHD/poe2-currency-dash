<script setup lang="ts">
import type { ExchangeType } from '~~/shared/types/poe'
import type { RangeMode } from '~/composables/useDashboardSettings'

interface SelectOption {
  label: string
  value?: string
  avatar?: { src: string, alt: string }
  description?: string
  disabled?: boolean
  type?: 'label' | 'separator'
}

interface TypeOption {
  label: string
  value?: ExchangeType
  type?: 'label' | 'separator'
}

defineProps<{
  leagueOptions: Array<{ label: string, value: string }>
  typeOptions: TypeOption[][]
  targetOptions: SelectOption[][]
  rangeOptions: Array<{ label: string, value: RangeMode, disabled?: boolean }>
  leaguesLoading: boolean
  exchangeLoading: boolean
  exchangeFetching: boolean
  lastUpdated: string | null
  snapshotCount: number
  demoAvailable?: boolean
  demoPreparing?: boolean
}>()

const league = defineModel<string>('league', { required: true })
const type = defineModel<ExchangeType>('type', { required: true })
const targetId = defineModel<string>('targetId', { required: true })
const range = defineModel<RangeMode>('range', { required: true })
const invertRate = defineModel<boolean>('invertRate', { required: true })
const demoMode = defineModel<boolean>('demoMode', { default: false })
</script>

<template>
  <UCard
    :ui="{
      root: 'ring-1 ring-default shadow-sm bg-gradient-to-b from-elevated to-muted/30 dark:from-elevated dark:to-muted/20',
      body: 'p-4 sm:p-5 space-y-4'
    }"
  >
    <div class="flex items-center justify-between gap-3">
      <div>
        <h2 class="text-sm font-semibold text-highlighted">
          Filters
        </h2>
        <p class="text-xs text-muted mt-0.5">
          Choose league, category, target currency, and range.
        </p>
      </div>
      <div
        v-if="exchangeFetching"
        class="inline-flex items-center gap-1.5 text-xs text-primary"
      >
        <UIcon
          name="i-lucide-loader-circle"
          class="size-3.5 animate-spin"
        />
        <span>Refreshing</span>
      </div>
    </div>

    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <div class="space-y-1.5">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">League</label>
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
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Category</label>
        <USelectMenu
          v-model="type"
          :items="typeOptions"
          value-key="value"
          label-key="label"
          class="w-full"
        />
      </div>

      <div class="space-y-1.5">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Value shown in</label>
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
        <label class="inline-flex items-center gap-2 pt-1 text-xs text-muted cursor-pointer select-none">
          <USwitch
            v-model="invertRate"
            size="xs"
          />
          <span>{{ invertRate ? 'Show how many selected per 1 target' : 'Show how much target per 1 selected' }}</span>
        </label>
      </div>

      <div class="space-y-1.5">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Time range</label>
        <USelect
          v-model="range"
          :items="rangeOptions"
          value-key="value"
          label-key="label"
          class="w-full"
        />
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-default/80 pt-3 text-xs text-muted">
      <span class="inline-flex items-center gap-1.5">
        <UIcon
          name="i-lucide-database"
          class="size-3.5 text-dimmed"
        />
        <span>poe.ninja exchange API</span>
      </span>
      <span class="inline-flex items-center gap-1.5">
        <UIcon
          name="i-lucide-clock"
          class="size-3.5 text-dimmed"
        />
        <span>Last fetch: {{ lastUpdated ?? '—' }}</span>
      </span>
      <span class="inline-flex items-center gap-1.5">
        <UIcon
          name="i-lucide-hard-drive"
          class="size-3.5 text-dimmed"
        />
        <span>{{ snapshotCount }} snapshots stored</span>
      </span>
      <label
        v-if="demoAvailable"
        class="inline-flex items-center gap-2 cursor-pointer select-none sm:ml-auto"
      >
        <USwitch
          v-model="demoMode"
          size="xs"
        />
        <span class="inline-flex items-center gap-1.5">
          <UIcon
            v-if="demoPreparing"
            name="i-lucide-loader-circle"
            class="size-3.5 animate-spin text-primary"
          />
          {{ demoPreparing ? 'Preparing demo data…' : 'Demo history' }}
        </span>
      </label>
    </div>
  </UCard>
</template>
