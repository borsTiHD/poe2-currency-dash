<script setup lang="ts">
import type { GggArbitrageCurrency, GggArbitrageReferenceRates } from '~~/shared/types/poe'
import { sumGoldFees } from '~~/shared/utils/goldFees'
import { knownTradeGoldFee } from '~~/shared/utils/goldFeeTable'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { ARBITRAGE_CURRENCIES, mainRate } from '~/utils/arbitrage'
import type { LoopChange } from '~/utils/arbitragePlan'
import { LOOP_PLAN_TOLERANCE, changeLoop, mainLoopRates, nextLoopPlan, resolveLoop } from '~/utils/arbitragePlan'
import { formatArbitrageAmount, formatArbitragePercent } from '~/utils/arbitrageFormat'

const props = defineProps<{
  rates: GggArbitrageReferenceRates | null
  windowLabel: string
}>()

const showExact = defineModel<boolean>('exact', { required: true })

const { t, locale } = useI18n()
const start = ref<GggArbitrageCurrency>('exalted')
const amount = ref(1000)
const auto = ref(true)
/** Changes per direction, keyed by its first detour currency. */
const changes = ref(new Map<GggArbitrageCurrency, LoopChange>())
const expanded = ref(new Set<GggArbitrageCurrency>())

watch(start, (next, previous) => {
  changes.value.clear()
  const rate = props.rates ? mainRate(props.rates, previous, next) : null
  if (rate) amount.value = Math.max(1, Math.round(Number((amount.value * rate).toPrecision(2))))
})

function onAmountInput(value: number | null | undefined) {
  if (typeof value === 'number') amount.value = value
}

const loops = computed(() => {
  const rates = props.rates
  if (!rates) return []
  const [first, second] = ARBITRAGE_CURRENCIES.filter(currency => currency !== start.value) as [GggArbitrageCurrency, GggArbitrageCurrency]
  return ([[first, second], [second, first]] as const).flatMap(([via, then]) => {
    const path = [start.value, via, then, start.value] as const
    const average = mainLoopRates(rates, path)
    if (!average) return []
    const change = changes.value.get(via)
    const loop = resolveLoop(average, change, auto.value ? null : amount.value)
    const { plan, detail } = loop
    if (!detail) return []
    const [a, b, c] = loop.rates
    const from = auto.value ? 1 : amount.value
    // Without a plan the amount is too small for whole units, then the exact amounts are shown.
    const amounts = plan ? [plan.start, ...plan.trades.map(trade => trade.get)] : [from, from * a, from * a * b, from * a * b * c]
    const trades = path.slice(1).map((currency, index) => ({
      give: { name: fullName(path[index]!), amount: plan ? plan.trades[index]!.give : amounts[index]! },
      get: { name: fullName(currency), amount: amounts[index + 1]! }
    }))
    return [{
      via,
      path,
      average,
      change,
      loopRates: loop.rates,
      plan,
      detail,
      steps: path.map((currency, index) => {
        const shown = format(amounts[index]!)
        const exact = plan && index > 0 ? format(plan.trades[index - 1]!.exact) : shown
        return { currency, amount: shown, exact: exact === shown ? null : exact, rate: index > 0 ? rateText(loop.rates[index - 1]!) : null }
      }),
      trades,
      hasGold: sumGoldFees(trades.map(knownTradeGoldFee)).byReceived !== null,
      gain: plan ? plan.gain : a * b * c - 1,
      exactGain: a * b * c - 1,
      canDecrease: nextLoopPlan(loop.rates, detail.start, -1) !== null,
      canIncrease: nextLoopPlan(loop.rates, detail.start, 1) !== null
    }]
  })
})
type MainLoop = typeof loops.value[number]

function customize(loop: MainLoop, change: Partial<LoopChange>) {
  const next = changeLoop(loop.change, change)
  if (next) changes.value.set(loop.via, next)
  else changes.value.delete(loop.via)
}

function setOwnRate(loop: MainLoop, index: number, value: number | null) {
  const rates = [...loop.change?.rates ?? [null, null, null]] as LoopChange['rates']
  rates[index] = value
  customize(loop, { rates })
}

function stepAmount(loop: MainLoop, direction: 1 | -1) {
  const next = nextLoopPlan(loop.loopRates, loop.detail.start, direction)
  if (next) customize(loop, { amount: next.start })
}

function toggle(loop: MainLoop) {
  if (!expanded.value.delete(loop.via)) expanded.value.add(loop.via)
}

const startOptions = computed(() => ARBITRAGE_CURRENCIES.map(currency => ({
  label: name(currency),
  value: currency,
  avatar: { src: image(currency), alt: fullName(currency) }
})))

function name(currency: GggArbitrageCurrency): string {
  return t(`arbitrage.currency.${currency}`)
}

function fullName(currency: GggArbitrageCurrency): string {
  return TYPICAL_CURRENCY_META[currency].name
}

function image(currency: GggArbitrageCurrency): string {
  return TYPICAL_CURRENCY_META[currency].image
}

function format(value: number): string {
  return formatArbitrageAmount(value, locale.value)
}

function rateText(rate: number): string {
  return rate < 1 ? t('arbitrage.cycle.rateInverse', { rate: format(1 / rate) }) : t('arbitrage.cycle.rate', { rate: format(rate) })
}

function percent(value: number): string {
  return formatArbitragePercent(value * 100, locale.value)
}
</script>

<template>
  <section class="border border-default bg-elevated">
    <header class="flex flex-wrap items-end gap-x-6 gap-y-3 border-b border-default px-4 py-3 sm:px-5">
      <div class="min-w-0 flex-1 basis-64 space-y-0.5">
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
          {{ t('arbitrage.cycle.title') }}
        </h2>
        <p class="text-xs text-muted">
          {{ t('arbitrage.cycle.subtitle', { window: windowLabel }) }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <UTooltip
          :text="t('arbitrage.cycle.autoHint', { tolerance: LOOP_PLAN_TOLERANCE * 100 })"
          :ui="{ content: 'h-auto max-w-sm', text: 'whitespace-normal' }"
        >
          <UButton
            :color="auto ? 'primary' : 'neutral'"
            :variant="auto ? 'soft' : 'outline'"
            size="sm"
            icon="i-lucide-wand-sparkles"
            :aria-pressed="auto"
            @click="auto = !auto"
          >
            {{ t('arbitrage.cycle.auto') }}
          </UButton>
        </UTooltip>
        <UInputNumber
          v-if="!auto"
          :model-value="amount"
          :min="1"
          :max="1000000000"
          :step-snapping="false"
          :format-options="{ maximumFractionDigits: 0 }"
          :increment="false"
          :decrement="false"
          disable-wheel-change
          :aria-label="t('arbitrage.cycle.amount')"
          size="sm"
          class="w-28"
          :ui="{ base: 'text-right' }"
          @update:model-value="onAmountInput"
        />
        <USelect
          v-model="start"
          :items="startOptions"
          :avatar="{ src: image(start), alt: fullName(start) }"
          size="sm"
          class="w-36"
          :aria-label="t('arbitrage.cycle.start')"
        />
      </div>
    </header>

    <div
      v-if="!loops.length"
      class="px-4 py-6 text-center text-sm text-muted"
    >
      {{ t('arbitrage.cycle.unavailable') }}
    </div>
    <div
      v-else
      class="divide-y divide-default"
    >
      <div
        v-for="loop in loops"
        :key="loop.via"
      >
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
          <template
            v-for="(step, index) in loop.steps"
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
              <span class="text-[10px] tabular-nums">{{ step.rate }}</span>
            </div>
            <div class="flex items-center gap-1.5 rounded-sm border border-default bg-default px-2 py-1">
              <ItemIcon
                :src="image(step.currency)"
                :alt="fullName(step.currency)"
                class="size-5 object-contain"
              />
              <span class="flex flex-col leading-tight tabular-nums">
                <span class="font-medium text-highlighted">{{ step.amount }}</span>
                <span
                  v-if="showExact && step.exact"
                  class="text-[10px] text-dimmed"
                >{{ step.exact }}</span>
              </span>
              <span class="text-xs text-muted">{{ name(step.currency) }}</span>
            </div>
          </template>
          <span
            v-if="!loop.plan"
            class="text-[11px] text-dimmed"
          >{{ t('arbitrage.plan.tooSmall') }}</span>
          <span
            v-if="loop.change"
            class="inline-flex items-center gap-0.5 text-[11px] text-primary"
          >
            <UIcon
              name="i-lucide-pencil"
              class="size-3 shrink-0"
            />
            {{ t('arbitrage.plan.customized') }}
          </span>
          <div class="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
            <GoldFee
              v-if="loop.hasGold"
              :trades="loop.trades"
              show-total
            />
            <span class="flex flex-col items-end">
              <UBadge
                :color="loop.gain > 0 ? 'success' : 'error'"
                variant="subtle"
                class="tabular-nums"
              >
                {{ percent(loop.gain) }}
              </UBadge>
              <span
                v-if="showExact && loop.plan"
                class="text-[10px] text-dimmed tabular-nums"
              >{{ t('arbitrage.plan.exactShort', { value: percent(loop.exactGain) }) }}</span>
            </span>
            <UButton
              color="neutral"
              variant="ghost"
              size="xs"
              :trailing-icon="expanded.has(loop.via) ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
              :aria-expanded="expanded.has(loop.via)"
              :aria-controls="`main-loop-${loop.via}`"
              @click="toggle(loop)"
            >
              {{ t('arbitrage.cycle.adjust') }}
            </UButton>
          </div>
        </div>
        <div
          v-if="expanded.has(loop.via)"
          :id="`main-loop-${loop.via}`"
          class="space-y-3 border-t border-default bg-accented/20 px-4 py-3 sm:px-5"
        >
          <ArbitragePlanControls
            v-model:exact="showExact"
            :start="loop.detail.start"
            :currency="start"
            :can-decrease="loop.canDecrease"
            :can-increase="loop.canIncrease"
            :customized="loop.change !== undefined"
            @amount="customize(loop, { amount: $event })"
            @step="stepAmount(loop, $event)"
            @reset="changes.delete(loop.via)"
          />
          <ol class="grid gap-2 md:grid-cols-3">
            <li
              v-for="(trade, index) in loop.detail.trades"
              :key="index"
              class="min-w-0 space-y-2 border border-default bg-default px-3 py-2.5"
            >
              <span class="block font-condensed text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">{{ index + 1 }}. {{ t('arbitrage.liquidity.exchange') }}</span>
              <div class="flex flex-wrap items-center gap-1.5 text-sm tabular-nums">
                <ArbitrageCopyName
                  :name="fullName(loop.path[index]!)"
                  :image="image(loop.path[index]!)"
                  :amount="format(trade.give)"
                />
                <UIcon
                  name="i-lucide-arrow-right"
                  class="size-3.5 shrink-0 text-dimmed"
                />
                <ArbitrageCopyName
                  :name="fullName(loop.path[index + 1]!)"
                  :image="image(loop.path[index + 1]!)"
                  :amount="format(trade.get)"
                />
              </div>
              <ArbitrageRateField
                :from="{ name: name(loop.path[index]!), image: image(loop.path[index]!) }"
                :to="{ name: name(loop.path[index + 1]!), image: image(loop.path[index + 1]!) }"
                :average="loop.average[index]!"
                :own="loop.change?.rates[index] ?? null"
                @change="setOwnRate(loop, index, $event)"
              />
              <ArbitrageTradeExact
                v-if="showExact"
                :trade="trade"
                :average="loop.average[index]!"
              />
            </li>
          </ol>
          <ArbitragePlanResult
            :plan="loop.detail"
            :currency="start"
            :own-rates="loop.change?.rates ?? []"
            :bought="[name(loop.path[1]), name(loop.path[2])]"
            :show-exact="showExact"
          />
          <p
            v-if="!loop.plan"
            class="text-xs leading-5 text-muted"
          >
            {{ t('arbitrage.plan.raised') }}
          </p>
        </div>
      </div>
    </div>

    <p class="layout-hint border-t border-default px-4 py-3 text-xs leading-5 text-muted sm:px-5">
      {{ t('arbitrage.cycle.explain') }}
    </p>
  </section>
</template>
