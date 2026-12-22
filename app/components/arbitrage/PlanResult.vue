<script setup lang="ts">
import type { GggArbitrageCurrency } from '~~/shared/types/poe'
import type { LoopPlan } from '~/utils/arbitragePlan'
import { formatArbitrageAmount, formatArbitragePercent } from '~/utils/arbitrageFormat'

const props = defineProps<{
  plan: LoopPlan
  currency: GggArbitrageCurrency
  ownRates: Array<number | null>
  /** What the first and the second trade buy, to name the rests. */
  bought: string[]
  showExact: boolean
}>()

const { t, locale } = useI18n()

const profit = computed(() => props.plan.end - props.plan.start)
const ownCount = computed(() => props.ownRates.filter(rate => rate !== null).length)
const currencyName = computed(() => t(`arbitrage.currency.${props.currency}`))
const rests = computed(() => props.bought.slice(0, 2).flatMap((name, index) => {
  const rest = props.plan.trades[index]!.rest
  return rest > 0 ? [`${amount(rest)} ${name}`] : []
}))

function amount(value: number): string {
  return formatArbitrageAmount(value, locale.value)
}

function percent(value: number, suffix?: string): string {
  return formatArbitragePercent(value * 100, locale.value, suffix)
}
</script>

<template>
  <div
    class="flex flex-wrap items-center gap-x-5 gap-y-1.5 border border-default bg-default px-3 py-2.5 text-xs leading-5 tabular-nums"
    aria-live="polite"
  >
    <span class="font-condensed text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">{{ t('arbitrage.plan.result') }}</span>
    <span class="flex gap-1 text-sm">
      <span class="text-muted">{{ amount(plan.start) }} →</span>
      <span class="font-medium text-highlighted">{{ amount(plan.end) }} {{ currencyName }}</span>
    </span>
    <span
      class="text-sm font-medium"
      :class="profit > 0 ? 'text-success' : profit < 0 ? 'text-error' : 'text-muted'"
    >{{ profit > 0 ? '+' : '' }}{{ amount(profit) }} ({{ percent(plan.gain) }})</span>
    <span
      v-if="showExact"
      class="text-muted"
    >{{ t('arbitrage.plan.exactResult', { exact: percent(plan.exactGain), loss: percent(plan.gain - plan.exactGain, t('arbitrage.pointsSuffix')) }) }}</span>
    <span
      v-if="rests.length"
      class="text-muted"
    >{{ t('arbitrage.plan.rests', { items: rests.join(', '), value: amount(plan.restValue), base: currencyName }) }}</span>
    <span
      class="flex items-center gap-1.5 md:ml-auto"
      :class="ownCount ? 'text-default' : 'text-dimmed'"
    >
      <UIcon
        :name="ownCount ? (profit > 0 ? 'i-lucide-circle-check' : 'i-lucide-circle-x') : 'i-lucide-pencil'"
        class="size-3.5 shrink-0"
        :class="ownCount ? (profit > 0 ? 'text-success' : 'text-error') : ''"
      />
      {{ ownCount ? t(profit > 0 ? 'arbitrage.plan.worthIt' : 'arbitrage.plan.notWorthIt', { count: ownCount }) : t('arbitrage.plan.enterRates') }}
    </span>
  </div>
</template>
