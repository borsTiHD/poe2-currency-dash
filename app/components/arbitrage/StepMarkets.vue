<script setup lang="ts">
import type { GggArbitrageCurrency } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import type { ArbitrageLoopStep } from '~/utils/arbitrage'
import type { ArbitrageIssue, ArbitrageStepMarket } from '~/utils/arbitrageMarket'
import type { LoopPlan, LoopRates } from '~/utils/arbitragePlan'
import { formatArbitrageAmount } from '~/utils/arbitrageFormat'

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

    <ArbitragePlanControls
      v-model:exact="showExact"
      :start="plan.start"
      :currency="base"
      :can-decrease="canDecrease"
      :can-increase="canIncrease"
      :customized="customized"
      @amount="emit('amount', $event)"
      @step="emit('step', $event)"
      @reset="emit('reset')"
    />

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
        <ArbitrageTradeExact
          v-if="showExact"
          :trade="plan.trades[index]!"
          :average="averageRates[index]!"
        />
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

    <ArbitragePlanResult
      :plan="plan"
      :currency="base"
      :own-rates="ownRates"
      :bought="markets.map(market => nameOf(market.to))"
      :show-exact="showExact"
    />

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
