<script setup lang="ts">
import type { GggArbitrageCurrency } from '~~/shared/types/poe'
import type { ArbitrageHistoryCell } from '~/utils/arbitrage'

defineProps<{
  base: GggArbitrageCurrency
  windowHours: number
}>()

const { t } = useI18n()

const HISTORY_LEGEND: ArbitrageHistoryCell[] = ['better', 'worse', 'usual', 'none']
const HISTORY_EXAMPLE: ArbitrageHistoryCell[] = ['usual', 'worse', 'usual', 'better', 'better', 'better']
</script>

<template>
  <LayoutPanel class="layout-hint px-4 py-4 sm:px-5">
    <LayoutPanelTitle>
      {{ t('arbitrage.howTo.title') }}
    </LayoutPanelTitle>
    <ol class="mt-3 grid gap-4 text-sm leading-6 text-muted md:grid-cols-3">
      <li
        v-for="step in 3"
        :key="step"
        class="flex gap-3"
      >
        <span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{{ step }}</span>
        <div class="min-w-0">
          <h3 class="font-medium text-highlighted">
            {{ t(`arbitrage.howTo.step${step}Title`) }}
          </h3>
          <p>{{ t(`arbitrage.howTo.step${step}`, { base: t(`arbitrage.currency.${base}`) }) }}</p>
        </div>
      </li>
    </ol>
    <div class="mt-4 space-y-2 border-t border-default pt-3 text-xs leading-5 text-muted">
      <p>
        <span class="font-medium text-highlighted">{{ t('arbitrage.columns.history') }}:</span>
        {{ t('arbitrage.howTo.history', { hours: windowHours }) }}
      </p>
      <ul class="flex flex-wrap gap-x-5 gap-y-1.5">
        <li
          v-for="cell in HISTORY_LEGEND"
          :key="cell"
          class="flex items-center gap-1.5"
        >
          <ArbitrageHistoryBoxes :cells="[cell]" />
          {{ t(`arbitrage.howTo.cells.${cell}`) }}
        </li>
        <li class="flex items-center gap-1.5">
          <ArbitrageHistoryBoxes :cells="HISTORY_EXAMPLE" />
          <span class="font-semibold text-highlighted">3×</span>
          {{ t('arbitrage.howTo.example') }}
        </li>
      </ul>
    </div>
  </LayoutPanel>
</template>
