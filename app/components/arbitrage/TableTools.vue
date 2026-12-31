<script setup lang="ts">
import type { ArbitrageSettings } from '~/utils/arbitrage'

defineProps<{
  shown: number
  total: number
  /** Loops that paid more than usual several times in a row. */
  notable: number
  windowLabel: string
  /** Newest hour of the data, unset while it is loading. */
  latestLabel?: string
}>()

const settings = defineModel<ArbitrageSettings>({ required: true })

const { t } = useI18n()

const sortOptions = computed(() => [
  { label: t('arbitrage.sort.excess'), value: 'excess' },
  { label: t('arbitrage.sort.streak'), value: 'streak' },
  { label: t('arbitrage.sort.profit'), value: 'profit' },
  { label: t('arbitrage.sort.volume'), value: 'volume' },
  { label: t('arbitrage.sort.profitPerGold'), value: 'profitPerGold' },
  { label: t('arbitrage.sort.gold'), value: 'gold' }
])
const viewOptions = computed(() => [
  { label: t('arbitrage.view.simple'), value: 'simple' },
  { label: t('arbitrage.view.detail'), value: 'detail' }
])
</script>

<template>
  <div class="flex min-w-0 flex-col gap-0.5 lg:flex-1">
    <div class="flex flex-wrap items-baseline gap-x-2">
      <LayoutPanelTitle>
        {{ t('arbitrage.tableTitle') }}
      </LayoutPanelTitle>
      <span class="text-xs text-dimmed">{{ t('arbitrage.rowCount', { count: shown, total: total }) }}</span>
    </div>
    <span class="text-xs text-muted">{{ t('arbitrage.tableSummary', { count: notable, window: windowLabel }) }}</span>
    <span
      v-if="latestLabel"
      class="flex items-center gap-1 text-xs text-muted"
    >
      <UIcon
        name="i-lucide-clock"
        class="size-3 shrink-0"
      />
      {{ t('arbitrage.latestSummary', { time: latestLabel }) }}
    </span>
  </div>
  <div class="flex flex-wrap items-center gap-x-4 gap-y-2.5 lg:shrink-0 lg:flex-col lg:items-end">
    <div class="flex w-full flex-wrap items-center gap-3 sm:w-auto">
      <USelect
        v-model="settings.view"
        :items="viewOptions"
        size="sm"
        class="w-32"
        :aria-label="t('arbitrage.view.label')"
      />
      <USelect
        v-model="settings.sort"
        :items="sortOptions"
        size="sm"
        class="w-48"
        :aria-label="t('arbitrage.sort.label')"
      />
      <UInput
        v-model="settings.query"
        icon="i-lucide-search"
        :placeholder="t('arbitrage.searchPlaceholder')"
        size="sm"
        class="w-full sm:w-56"
      />
    </div>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <UTooltip
        :text="t('arbitrage.plausibleHint')"
        :ui="{ content: 'h-auto max-w-sm', text: 'whitespace-normal' }"
      >
        <USwitch
          v-model="settings.plausibleOnly"
          size="sm"
          :label="t('arbitrage.plausibleOnly')"
        />
      </UTooltip>
      <UTooltip
        :text="t('arbitrage.plan.showExactHint')"
        :ui="{ content: 'h-auto max-w-sm', text: 'whitespace-normal' }"
      >
        <USwitch
          v-model="settings.showExact"
          size="sm"
          :label="t('arbitrage.plan.showExact')"
        />
      </UTooltip>
    </div>
  </div>
</template>
