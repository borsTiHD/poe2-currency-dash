<script setup lang="ts">
import type { GggArbitrageCurrency, GggArbitrageReferenceRates } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import type { ArbitrageCycle } from '~/utils/arbitrage'
import { ARBITRAGE_CURRENCIES, AUTO_AMOUNT_TOLERANCE, autoCycleAmount, mainCurrencyCycle, tradesFromSteps } from '~/utils/arbitrage'
import { formatArbitrageAmount, formatArbitragePercent } from '~/utils/arbitrageFormat'

const props = defineProps<{
  rates: GggArbitrageReferenceRates | null
  windowLabel: string
}>()

const { t, locale } = useI18n()
const start = ref<GggArbitrageCurrency>('exalted')
const amount = ref(1000)
const auto = ref(false)

const autoResult = computed(() => props.rates ? autoCycleAmount(props.rates, start.value) : null)

watch([auto, autoResult], () => {
  if (auto.value && autoResult.value) amount.value = autoResult.value.amount
}, { immediate: true })

function onAmountInput(value: number | null | undefined) {
  if (typeof value !== 'number' || value === amount.value) return
  auto.value = false
  amount.value = value
}

watch(start, (next, previous) => {
  const rates = props.rates
  if (!rates || auto.value) return
  const cycle = mainCurrencyCycle(rates, [previous, next, ARBITRAGE_CURRENCIES.find(c => c !== previous && c !== next)!], amount.value)
  const converted = cycle?.steps[1]?.amount
  if (converted) amount.value = Math.max(1, Math.round(Number(converted.toPrecision(2))))
})

const others = computed(() => ARBITRAGE_CURRENCIES.filter(currency => currency !== start.value) as [GggArbitrageCurrency, GggArbitrageCurrency])
const cycles = computed(() => {
  const rates = props.rates
  if (!rates || !(amount.value > 0)) return []
  const [first, second] = others.value
  return [
    mainCurrencyCycle(rates, [start.value, first, second], amount.value),
    mainCurrencyCycle(rates, [start.value, second, first], amount.value)
  ].filter(cycle => cycle !== null)
})

const startOptions = computed(() => ARBITRAGE_CURRENCIES.map(currency => ({
  label: t(`arbitrage.currency.${currency}`),
  value: currency,
  avatar: { src: TYPICAL_CURRENCY_META[currency].image, alt: TYPICAL_CURRENCY_META[currency].name }
})))

function format(value: number): string {
  return formatArbitrageAmount(value, locale.value)
}

function cycleTrades(cycle: ArbitrageCycle) {
  return tradesFromSteps(cycle.steps.map(step => ({ name: TYPICAL_CURRENCY_META[step.currency].name, amount: step.amount })))
}

function changeText(value: number): string {
  return formatArbitragePercent(value, locale.value)
}
</script>

<template>
  <section class="border border-default bg-elevated">
    <header class="flex flex-wrap items-end gap-x-6 gap-y-3 border-b border-default px-4 py-3 sm:px-5">
      <div class="min-w-0 flex-1 space-y-0.5">
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
          {{ t('arbitrage.cycle.title') }}
        </h2>
        <p class="text-xs text-muted">
          {{ t('arbitrage.cycle.subtitle', { window: windowLabel }) }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <UTooltip :text="t('arbitrage.cycle.autoHint', { tolerance: AUTO_AMOUNT_TOLERANCE.toLocaleString(locale) })">
          <UButton
            :color="auto ? 'primary' : 'neutral'"
            :variant="auto ? 'soft' : 'outline'"
            size="sm"
            icon="i-lucide-wand-sparkles"
            :disabled="!autoResult"
            :aria-pressed="auto"
            @click="auto = !auto"
          >
            {{ t('arbitrage.cycle.auto') }}
          </UButton>
        </UTooltip>
        <UInputNumber
          :model-value="amount"
          :min="0.01"
          :max="1000000000"
          :step-snapping="false"
          :format-options="{ maximumFractionDigits: 2 }"
          :increment="false"
          :decrement="false"
          :aria-label="t('arbitrage.cycle.amount')"
          size="sm"
          class="w-28"
          :ui="{ base: 'text-right' }"
          @update:model-value="onAmountInput"
        />
        <USelect
          v-model="start"
          :items="startOptions"
          :avatar="{ src: TYPICAL_CURRENCY_META[start].image, alt: TYPICAL_CURRENCY_META[start].name }"
          size="sm"
          class="w-36"
          :aria-label="t('arbitrage.cycle.start')"
        />
      </div>
    </header>

    <div
      v-if="!cycles.length"
      class="px-4 py-6 text-center text-sm text-muted"
    >
      {{ t('arbitrage.cycle.unavailable') }}
    </div>
    <div
      v-else
      class="divide-y divide-default"
    >
      <div
        v-for="cycle in cycles"
        :key="cycle.steps.map(step => step.currency).join('>')"
        class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5"
      >
        <template
          v-for="(step, index) in cycle.steps"
          :key="index"
        >
          <div
            v-if="index > 0"
            class="flex flex-col items-center text-dimmed"
          >
            <UIcon
              name="i-lucide-arrow-right"
              class="size-4"
            />
            <span class="text-[10px] tabular-nums">{{ t('arbitrage.cycle.rate', { rate: format(step.rate ?? 0) }) }}</span>
          </div>
          <div class="flex items-center gap-1.5 rounded-sm border border-default bg-default px-2 py-1">
            <img
              :src="TYPICAL_CURRENCY_META[step.currency].image"
              :alt="TYPICAL_CURRENCY_META[step.currency].name"
              class="size-5 object-contain"
            >
            <span class="font-medium tabular-nums text-highlighted">{{ format(step.amount) }}</span>
            <span class="text-xs text-muted">{{ t(`arbitrage.currency.${step.currency}`) }}</span>
          </div>
        </template>
        <GoldFee
          :trades="cycleTrades(cycle)"
          show-total
          class="ml-auto"
        />
        <UBadge
          :color="cycle.change > 0 ? 'success' : 'error'"
          variant="subtle"
          class="tabular-nums"
        >
          {{ changeText(cycle.change) }}
        </UBadge>
      </div>
    </div>

    <p
      v-if="auto && autoResult"
      class="border-t border-default px-4 py-2 text-xs text-muted sm:px-5"
    >
      {{ t('arbitrage.cycle.autoResult', {
        amount: format(autoResult.amount),
        start: t(`arbitrage.currency.${start}`),
        first: format(autoResult.targetAmounts[0]),
        second: format(autoResult.targetAmounts[1]),
        target: t(`arbitrage.currency.${autoResult.target}`)
      }) }}
    </p>
    <p class="layout-hint border-t border-default px-4 py-3 text-xs leading-5 text-muted sm:px-5">
      {{ t('arbitrage.cycle.explain') }}
    </p>
  </section>
</template>
