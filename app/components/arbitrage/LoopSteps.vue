<script setup lang="ts">
import type { ArbitrageLiquidity } from '~/utils/arbitrageMarket'

defineProps<{
  steps: Array<{ name: string, image?: string, amount: string, isItem: boolean }> | null
  /** How easily the market absorbs each trade between two steps. */
  levels: ArbitrageLiquidity[]
  text: string
  /** Change of the rates since the window average, shown when it is large. */
  warning?: string
  /** Short remark about the rates used. */
  note?: string
  /** Break the steps over several lines instead of keeping them on one. */
  wrap?: boolean
  expanded: boolean
  controls: string
}>()

const emit = defineEmits<{ toggle: [] }>()
const { t } = useI18n()
</script>

<template>
  <button
    v-if="steps"
    type="button"
    class="group flex cursor-pointer flex-col gap-0.5 rounded-xs text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    :aria-expanded="expanded"
    :aria-controls="controls"
    @click="emit('toggle')"
  >
    <span
      class="flex items-center gap-1"
      :class="wrap ? 'flex-wrap' : ''"
    >
      <template
        v-for="(step, index) in steps"
        :key="index"
      >
        <span
          v-if="index > 0"
          class="flex w-3.5 shrink-0 flex-col items-center"
          :title="levels[index - 1] === undefined ? undefined : t(`arbitrage.liquidity.level${levels[index - 1]}`)"
        >
          <UIcon
            name="i-lucide-arrow-right"
            class="size-3 text-dimmed"
          />
          <ArbitrageSignalBars
            v-if="levels[index - 1] !== undefined"
            :level="levels[index - 1]!"
          />
        </span>
        <span
          class="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap tabular-nums"
          :class="step.isItem ? 'text-default' : 'text-muted'"
        >
          <img
            v-if="step.image"
            :src="step.image"
            :alt="step.name"
            class="size-4 max-w-none object-contain"
          >
          <span
            v-else
            class="max-w-16 truncate"
          >{{ step.name }}</span>
          {{ step.amount }}
        </span>
      </template>
      <UIcon
        name="i-lucide-chevron-down"
        class="size-3.5 shrink-0 text-dimmed transition-transform group-hover:text-default motion-reduce:transition-none"
        :class="expanded ? 'rotate-180' : ''"
      />
    </span>
    <span class="flex flex-wrap items-center gap-x-1.5 text-[11px] text-dimmed">
      <span>{{ text }}</span>
      <span
        v-if="warning"
        class="inline-flex items-center gap-0.5 text-warning"
      >
        <UIcon
          name="i-lucide-triangle-alert"
          class="size-3 shrink-0"
        />
        {{ warning }}
      </span>
      <span v-if="note">{{ note }}</span>
    </span>
  </button>
  <span v-else>{{ text }}</span>
</template>
