<script setup lang="ts">
import type { CurrencySeries } from '~~/shared/types/poe'
import type { ResolvedLine } from '~/utils/rates'
import type { RangeMode } from '~/composables/useDashboardSettings'

defineProps<{
  series: CurrencySeries[]
  range: RangeMode
  targetName: string
  loading: boolean
  extremeSelected: string[]
  lineById: Map<string, ResolvedLine>
}>()

const logScale = defineModel<boolean>('logScale', { required: true })
</script>

<template>
  <UCard :ui="{ body: 'space-y-4' }">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h2 class="text-base font-semibold text-highlighted">
          Price history
        </h2>
        <p class="text-xs text-muted mt-0.5">
          <span v-if="range === '7d'">7-day sparkline from the poe.ninja API (real API data).</span>
          <span v-else>Collected local snapshots (real data gathered by this app over time). New points are added by the hourly snapshot task.</span>
        </p>
      </div>
      <div class="flex items-center gap-3">
        <label class="inline-flex items-center gap-2 text-xs text-muted cursor-pointer">
          <USwitch
            v-model="logScale"
            size="sm"
          />
          Log scale
        </label>
      </div>
    </div>

    <UAlert
      v-if="extremeSelected.length && !logScale"
      color="neutral"
      variant="subtle"
      icon="i-lucide-info"
      :description="`“${extremeSelected.map(id => lineById.get(id)?.name ?? id).join(', ')}” can dwarf other lines. Enable log scale or hide extreme values for readability.`"
    />

    <DashboardCurrencyChart
      :series="series"
      :mode="range === '7d' ? '7d' : 'history'"
      :target-name="targetName"
      :log-scale="logScale"
      :loading="loading"
    />

    <p class="text-[11px] text-dimmed">
      Cross-rate: <span class="font-mono">price(coin, target) = primaryValue(coin) / primaryValue(target)</span>. Both values come from the same poe.ninja overview (same reference unit), so the unit cancels out.
    </p>
  </UCard>
</template>
