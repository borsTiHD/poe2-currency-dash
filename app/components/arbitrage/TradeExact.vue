<script setup lang="ts">
import type { LoopPlanTrade } from '~/utils/arbitragePlan'
import { formatArbitrageAmount, formatArbitragePercent } from '~/utils/arbitrageFormat'

const props = defineProps<{
  trade: LoopPlanTrade
  /** Recorded rate of the trade; it decides which side is the "1", as in the rate field. */
  average: number
}>()

const { t, locale } = useI18n()

const difference = computed(() => {
  const value = props.trade.exact - props.trade.get
  return value < 0.005 ? '±0' : `-${formatArbitrageAmount(value, locale.value)}`
})
const wholeRate = computed(() => {
  const rate = props.trade.get / props.trade.give
  return formatArbitrageAmount(props.average < 1 ? 1 / rate : rate, locale.value)
})
</script>

<template>
  <dl class="grid grid-cols-[auto_1fr] gap-x-3 border-l-2 border-accented pl-2 text-xs leading-5 tabular-nums">
    <dt class="text-muted">
      {{ t('arbitrage.plan.exactAmount') }}
    </dt>
    <dd class="text-right text-default">
      {{ formatArbitrageAmount(trade.exact, locale) }} <span class="text-dimmed">({{ difference }})</span>
    </dd>
    <dt class="text-muted">
      {{ t('arbitrage.plan.wholeRate') }}
    </dt>
    <dd class="text-right text-default">
      {{ wholeRate }} <span class="text-dimmed">({{ formatArbitragePercent((trade.get / trade.exact - 1) * 100, locale) }})</span>
    </dd>
  </dl>
</template>
