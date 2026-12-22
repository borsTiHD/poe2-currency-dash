<script setup lang="ts">
import type { GggArbitrageCurrency } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import type { ArbitrageLoopStep } from '~/utils/arbitrage'
import type { ArbitrageIssue, ArbitrageStepMarket } from '~/utils/arbitrageMarket'
import type { LoopPlan, LoopRates } from '~/utils/arbitragePlan'
import { formatArbitrageAmount, formatArbitragePercent } from '~/utils/arbitrageFormat'

const props = defineProps<{
  markets: ArbitrageStepMarket[]
  item: { name: string, image?: string }
  base: GggArbitrageCurrency
  statsHours: number
  issues: ArbitrageIssue[]
  /** Remarks about the rates and the purchase limit. */
  notes: string[]
  plan: LoopPlan
  /** Recorded average rates and the visitor's own ones of the three trades. */
  averageRates: LoopRates
  ownRates: Array<number | null>
  customized: boolean
  /** The example amount is too small for whole units, so the plan uses another one. */
  raised: boolean
  canDecrease: boolean
  canIncrease: boolean
}>()

const emit = defineEmits<{
  amount: [value: number]
  step: [direction: 1 | -1]
  rate: [index: number, value: number | null]
  reset: []
}>()

const showExact = defineModel<boolean>('exact', { required: true })

const { t, locale } = useI18n()

const LEVEL_TEXT = ['text-error', 'text-warning', 'text-warning', 'text-success'] as const
const LEVEL_FILL = ['bg-error', 'bg-warning', 'bg-warning', 'bg-success'] as const

function amount(value: number): string {
  return formatArbitrageAmount(value, locale.value)
}

function percent(value: number): string {
  return formatArbitragePercent(value * 100, locale.value)
}

const amountKey = ref(0)

function changeAmount(value: number | null | undefined) {
  if (value === props.plan.start) return
  if (value) emit('amount', value)
  // The plan may keep its amount (rounded down to what the loop needs), then the field has to be redrawn.
  nextTick(() => amountKey.value++)
}

const ownCount = computed(() => props.ownRates.filter(rate => rate !== null).length)
const profit = computed(() => props.plan.end - props.plan.start)

/** Result of a trade: exact amount, difference of the whole units and the rate they really give. */
const comparisons = computed(() => props.plan.trades.map(({ give, get, exact }, index) => {
  const rate = get / give
  return {
    exact: formatArbitrageAmount(exact, locale.value),
    difference: formatDifference(get - exact),
    rate: formatArbitrageAmount(props.averageRates[index]! < 1 ? 1 / rate : rate, locale.value),
    percent: percent(get / exact - 1)
  }
}))

function formatDifference(value: number): string {
  return Math.abs(value) < 0.005 ? '±0' : `-${formatArbitrageAmount(Math.abs(value), locale.value)}`
}

const rests = computed(() => props.markets.slice(0, 2).flatMap((market, index) => {
  const rest = props.plan.trades[index]!.rest
  return rest > 0 ? [`${amount(rest)} ${nameOf(market.to)}`] : []
}))

function nameOf(step: ArbitrageLoopStep): string {
  return step.kind === 'item' ? props.item.name : t(`arbitrage.currency.${step.currency}`)
}

/** Name to search for on the in-game exchange. */
function fullNameOf(step: ArbitrageLoopStep): string {
  return step.kind === 'item' ? props.item.name : TYPICAL_CURRENCY_META[step.currency].name
}

function imageOf(step: ArbitrageLoopStep): string | undefined {
  return step.kind === 'item' ? props.item.image : TYPICAL_CURRENCY_META[step.currency].image
}

function shareText(share: number | null): string {
  if (share === null) return t('arbitrage.liquidity.noTrades')
  if (share > 1) return t('arbitrage.liquidity.shareHours', { hours: amount(share) })
  const percent = share * 100
  return t('arbitrage.liquidity.share', { percent: percent < 0.1 ? `<${(0.1).toLocaleString(locale.value)}` : percent.toLocaleString(locale.value, { maximumFractionDigits: percent < 10 ? 1 : 0 }) })
}

/** The traded thing of a step: the item, or the detour currency when two currencies are exchanged. */
function unitName(market: ArbitrageStepMarket): string {
  if (market.from.kind === 'item' || market.to.kind === 'item') return props.item.name
  return nameOf(market.from.currency === props.base ? market.to : market.from)
}

function stockText(market: ArbitrageStepMarket): string {
  if (!market.stock) return '–'
  const [low, high] = market.stock
  return low === high ? amount(low) : `${amount(low)} – ${amount(high)}`
}
</script>

<template>
  <div class="space-y-3 whitespace-normal">
    <ul
      v-if="issues.length"
      class="space-y-1"
    >
      <li
        v-for="issue in issues"
        :key="issue"
        class="flex items-start gap-1.5 text-xs leading-5 text-default"
      >
        <UIcon
          name="i-lucide-triangle-alert"
          class="mt-0.5 size-3.5 shrink-0 text-warning"
        />
        <span><span class="font-semibold">{{ t(`arbitrage.issues.${issue}`) }}:</span> {{ t(`arbitrage.issues.${issue}Hint`) }}</span>
      </li>
    </ul>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div class="flex items-center gap-2">
        <span class="text-xs text-muted">{{ t('arbitrage.plan.amount') }}</span>
        <UFieldGroup size="sm">
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-minus"
            :disabled="!canDecrease"
            :aria-label="t('arbitrage.plan.less')"
            :title="t('arbitrage.plan.less')"
            @click="emit('step', -1)"
          />
          <UInputNumber
            :key="amountKey"
            :model-value="plan.start"
            :min="1"
            :max="1000000000"
            :step-snapping="false"
            :format-options="{ maximumFractionDigits: 0 }"
            :increment="false"
            :decrement="false"
            disable-wheel-change
            class="w-24"
            :aria-label="t('arbitrage.plan.amountLabel', { base: t(`arbitrage.currency.${base}`) })"
            @update:model-value="changeAmount"
          />
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-plus"
            :disabled="!canIncrease"
            :aria-label="t('arbitrage.plan.more')"
            :title="t('arbitrage.plan.more')"
            @click="emit('step', 1)"
          />
        </UFieldGroup>
        <span class="text-xs text-default">{{ t(`arbitrage.currency.${base}`) }}</span>
      </div>
      <UButton
        v-if="customized"
        color="neutral"
        variant="ghost"
        size="xs"
        icon="i-lucide-rotate-ccw"
        @click="emit('reset')"
      >
        {{ t('arbitrage.reset') }}
      </UButton>
      <USwitch
        v-model="showExact"
        size="xs"
        class="ml-auto"
        :label="t('arbitrage.plan.showExact')"
      />
    </div>

    <ol class="grid gap-2 md:grid-cols-3">
      <li
        v-for="(market, index) in markets"
        :key="index"
        class="min-w-0 space-y-2 border border-default bg-default px-3 py-2.5"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="font-condensed text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">{{ index + 1 }}. {{ t(`arbitrage.liquidity.${market.kind}`) }}</span>
          <span
            class="inline-flex items-center gap-1 text-[11px] font-medium"
            :class="LEVEL_TEXT[market.level]"
          >
            <ArbitrageSignalBars :level="market.level" />
            {{ t(`arbitrage.liquidity.level${market.level}`) }}
          </span>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 text-sm tabular-nums">
          <template
            v-for="(step, side) in [market.from, market.to]"
            :key="side"
          >
            <UIcon
              v-if="side === 1"
              name="i-lucide-arrow-right"
              class="size-3.5 shrink-0 text-dimmed"
            />
            <ArbitrageCopyName
              :name="fullNameOf(step)"
              :image="imageOf(step)"
              :amount="amount(step.amount)"
            />
          </template>
        </div>
        <ArbitrageRateField
          :from="{ name: nameOf(market.from), image: imageOf(market.from) }"
          :to="{ name: nameOf(market.to), image: imageOf(market.to) }"
          :average="averageRates[index]!"
          :own="ownRates[index] ?? null"
          @change="emit('rate', index, $event)"
        />
        <dl
          v-if="showExact"
          class="grid grid-cols-[auto_1fr] gap-x-3 border-l-2 border-accented pl-2 text-xs leading-5 tabular-nums"
        >
          <dt class="text-muted">
            {{ t('arbitrage.plan.exactAmount') }}
          </dt>
          <dd class="text-right text-default">
            {{ comparisons[index]!.exact }} <span class="text-dimmed">({{ comparisons[index]!.difference }})</span>
          </dd>
          <dt class="text-muted">
            {{ t('arbitrage.plan.wholeRate') }}
          </dt>
          <dd class="text-right text-default">
            {{ comparisons[index]!.rate }} <span class="text-dimmed">({{ comparisons[index]!.percent }})</span>
          </dd>
        </dl>
        <div class="space-y-1">
          <div class="h-1.5 overflow-hidden rounded-full bg-accented">
            <div
              class="h-full min-w-1 rounded-full"
              :class="LEVEL_FILL[market.level]"
              :style="{ width: `${Math.min(100, (market.share ?? 0) * 100)}%` }"
            />
          </div>
          <p class="text-[11px] leading-4 text-muted">
            {{ shareText(market.share) }}
          </p>
        </div>
        <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs leading-5 tabular-nums">
          <dt class="text-muted">
            {{ t('arbitrage.liquidity.traded') }}
          </dt>
          <dd class="text-right text-default">
            {{ t('arbitrage.liquidity.perHour', { amount: amount(market.unitsPerHour) }) }}
            <span class="sr-only">{{ unitName(market) }}</span>
            <span
              v-if="market.basePerHour !== null"
              class="block text-[11px] leading-4 text-dimmed"
            >{{ t('arbitrage.liquidity.value', { amount: amount(market.basePerHour), base: t(`arbitrage.currency.${base}`) }) }}</span>
          </dd>
          <dt class="text-muted">
            {{ market.kind === 'sell' ? t('arbitrage.liquidity.demand') : t('arbitrage.liquidity.supply') }}
          </dt>
          <dd
            class="text-right"
            :class="market.stock && market.stock[1] < market.to.amount ? 'text-error' : 'text-default'"
          >
            {{ stockText(market) }} <span class="text-dimmed">{{ market.to.kind === 'item' ? t('arbitrage.liquidity.pieces') : nameOf(market.to) }}</span>
          </dd>
          <dt class="text-muted">
            {{ t('arbitrage.liquidity.active') }}
          </dt>
          <dd class="text-right text-default">
            {{ t('arbitrage.liquidity.activeHours', { hours: market.hours, total: statsHours }) }}
          </dd>
        </dl>
      </li>
    </ol>

    <div
      class="flex flex-wrap items-center gap-x-5 gap-y-1.5 border border-default bg-default px-3 py-2.5 text-xs leading-5 tabular-nums"
      aria-live="polite"
    >
      <span class="font-condensed text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">{{ t('arbitrage.plan.result') }}</span>
      <span class="flex gap-1 text-sm">
        <span class="text-muted">{{ amount(plan.start) }} →</span>
        <span class="font-medium text-highlighted">{{ amount(plan.end) }} {{ t(`arbitrage.currency.${base}`) }}</span>
      </span>
      <span
        class="text-sm font-medium"
        :class="profit > 0 ? 'text-success' : profit < 0 ? 'text-error' : 'text-muted'"
      >{{ profit > 0 ? '+' : '' }}{{ amount(profit) }} ({{ percent(plan.gain) }})</span>
      <span
        v-if="showExact"
        class="text-muted"
      >{{ t('arbitrage.plan.exactResult', { exact: percent(plan.exactGain), loss: formatArbitragePercent((plan.gain - plan.exactGain) * 100, locale, t('arbitrage.pointsSuffix')) }) }}</span>
      <span
        v-if="rests.length"
        class="text-muted"
      >{{ t('arbitrage.plan.rests', { items: rests.join(', '), value: amount(plan.restValue), base: t(`arbitrage.currency.${base}`) }) }}</span>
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

    <div class="space-y-1 text-xs leading-5 text-muted">
      <p class="layout-hint">
        {{ t('arbitrage.liquidity.legend') }}
      </p>
      <p v-if="raised">
        {{ t('arbitrage.plan.raised') }}
      </p>
      <p
        v-for="note in notes"
        :key="note"
      >
        {{ note }}
      </p>
    </div>
  </div>
</template>
