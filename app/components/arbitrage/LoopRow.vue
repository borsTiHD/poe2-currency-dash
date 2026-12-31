<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import type { GggArbitrageCurrency, GggArbitrageResponse } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import {
  GOLD_PROFIT_UNIT,
  arbitrageBreakEven,
  arbitrageHistoryCell,
  arbitrageMinVolume,
  arbitrageRowKey,
  hasMovingRates,
  mainRate,
  signedStreak
} from '~/utils/arbitrage'
import type { ArbitrageBreakEven, ArbitrageLoopStep, ArbitrageSettings } from '~/utils/arbitrage'
import { changeLoop, nextLoopPlan, planTrades, rowTrades, shownLoop, tradesForGold } from '~/utils/arbitragePlan'
import type { ArbitrageLoopRow, ArbitrageTrade, CustomLoop, LoopChange } from '~/utils/arbitragePlan'
import { arbitrageStepMarkets } from '~/utils/arbitrageMarket'
import type { ArbitrageIssue } from '~/utils/arbitrageMarket'
import { formatArbitrageAmount, formatArbitragePercent } from '~/utils/arbitrageFormat'
import type { ArbitrageColumnId } from '~/utils/tableColumns'

const props = defineProps<{
  row: ArbitrageLoopRow
  data: GggArbitrageResponse
  settings: ArbitrageSettings
  issues: ArbitrageIssue[]
  /** Change of this loop by the visitor, also one for the other direction. */
  customLoop?: CustomLoop
  expanded: boolean
  link?: RouteLocationRaw
  columns: Set<ArbitrageColumnId>
  cellPadding: string
  compact: boolean
}>()

const emit = defineEmits<{
  toggle: []
  /** Null = back to the average rates and the amount of the settings. */
  customize: [loop: CustomLoop | null]
}>()

const showExact = defineModel<boolean>('exact', { required: true })

const { t, locale } = useI18n()

const custom = computed(() => props.customLoop?.buyViaDetour === props.row.buyViaDetour ? props.customLoop : undefined)
const loop = computed(() => shownLoop(props.row, custom.value, props.settings.autoAmount ? null : props.settings.amount))
const baseLabel = computed(() => currencyName(props.settings.base))
const detailId = computed(() => `loop-${arbitrageRowKey(props.row).replace(/[^\w-]+/g, '-')}`)
const historyCells = computed(() => props.row.excessHistory.map(value => arbitrageHistoryCell(value, props.settings.streakMin)).reverse())

function amount(value: number): string {
  return formatArbitrageAmount(value, locale.value)
}

function percent(value: number | null | undefined): string {
  return formatArbitragePercent(value, locale.value)
}

function points(value: number): string {
  return formatArbitragePercent(value, locale.value, t('arbitrage.pointsSuffix'))
}

function currencyName(currency: GggArbitrageCurrency): string {
  return t(`arbitrage.currency.${currency}`)
}

function excessClass(value: number): string {
  if (Math.abs(value) <= props.settings.streakMin) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}

function customize(change: Partial<LoopChange>) {
  const next = changeLoop(custom.value, change)
  emit('customize', next && { ...next, buyViaDetour: props.row.buyViaDetour })
}

function setOwnRate(index: number, value: number | null) {
  const rates = [...custom.value?.rates ?? [null, null, null]] as CustomLoop['rates']
  rates[index] = value
  customize({ rates })
}

function stepAmount(direction: 1 | -1) {
  const { rates, detail } = loop.value
  const next = rates && detail ? nextLoopPlan(rates, detail.start, direction) : null
  if (next) customize({ amount: next.start })
}

/** A price per item, or for cheap items how many of them one unit of the currency has to buy. */
function breakEvenText(limit: ArbitrageBreakEven): string {
  return limit.maxPrice < 1
    ? t('arbitrage.breakEvenItems', { amount: amount(limit.minItems), currency: currencyName(limit.currency) })
    : t('arbitrage.breakEvenPrice', { price: amount(limit.maxPrice), currency: currencyName(limit.currency) })
}

const cycleText = computed(() => t(props.row.buyViaDetour ? 'arbitrage.cycleViaDetour' : 'arbitrage.cycleDirect', { via: currencyName(props.row.via), base: baseLabel.value }))

const warning = computed(() => {
  const { issues } = props
  if (issues.length) return `${t(`arbitrage.issues.${issues[0]}`)}${issues.length > 1 ? ` +${issues.length - 1}` : ''}`
  return hasMovingRates(props.row) ? percent(props.row.drift) : undefined
})

function rateNotes(limit: ArbitrageBreakEven | null): string[] {
  const { row, settings } = props
  const notes: string[] = []
  if (limit) {
    notes.push(t('arbitrage.breakEvenHint', { price: amount(limit.maxPrice), currency: currencyName(limit.currency), item: row.name }))
  }
  if (!row.usesLatest) notes.push(t('arbitrage.windowRateHint', { hours: settings.window }))
  else if (hasMovingRates(row)) {
    notes.push(t('arbitrage.driftHint', {
      hours: settings.window,
      direct: percent((row.loopDirect / row.direct - 1) * 100),
      indirect: percent((row.loopIndirect / row.indirect - 1) * 100)
    }))
  }
  return notes
}

function stepMarkets(trades: ArbitrageTrade[]) {
  const { row, data, settings } = props
  return arbitrageStepMarkets(row, trades, settings.base, data, data.reference ? mainRate(data.reference, row.via, settings.base) : null)
}

/** The loop as a chain of amounts: the button that opens the detail row. */
const steps = computed(() => {
  const { row, settings } = props
  const { trades, plan, detail } = loop.value
  const limit = arbitrageBreakEven(trades)
  const notes = [
    ...(row.usesLatest ? [] : [t('arbitrage.windowRate', { hours: settings.window })]),
    ...(trades.length && !plan ? [t('arbitrage.plan.tooSmall')] : [])
  ]
  const chain: ArbitrageLoopStep[] | null = trades.length ? [trades[0]!.from, ...trades.map(trade => trade.to)] : null
  return {
    steps: chain?.map((step, index) => {
      const shown = amount(step.amount)
      const exact = showExact.value && plan && index > 0 ? amount(plan.trades[index - 1]!.exact) : shown
      const isItem = step.kind === 'item'
      return {
        name: isItem ? row.name : currencyName(step.currency),
        image: isItem ? row.image : TYPICAL_CURRENCY_META[step.currency].image,
        amount: shown,
        isItem,
        ...(exact === shown ? {} : { exact })
      }
    }) ?? null,
    levels: chain && detail ? stepMarkets(planTrades(chain, detail)).map(market => market.level) : [],
    expanded: props.expanded,
    controls: detailId.value,
    text: limit ? breakEvenText(limit) : cycleText.value,
    warning: warning.value,
    customized: custom.value !== undefined,
    ...(notes.length ? { note: notes.join(' · ') } : {})
  }
})

const detail = computed(() => {
  const { row } = props
  const { rates, plan, detail: detailPlan } = loop.value
  if (!props.expanded || !detailPlan || !rates || !row.loopRates) return null
  const trades = rowTrades(row, detailPlan)
  return {
    markets: stepMarkets(trades),
    item: { name: row.name, image: row.image },
    base: props.settings.base,
    statsHours: props.data.statsHours,
    issues: props.issues,
    notes: rateNotes(arbitrageBreakEven(trades)),
    plan: detailPlan,
    averageRates: row.loopRates,
    ownRates: custom.value?.rates ?? [null, null, null],
    customized: custom.value !== undefined,
    raised: plan === null,
    canDecrease: nextLoopPlan(rates, detailPlan.start, -1) !== null,
    canIncrease: nextLoopPlan(rates, detailPlan.start, 1) !== null
  }
})
</script>

<template>
  <tr
    class="whitespace-nowrap hover:bg-accented/40"
    :class="columns.has('cycle') ? '' : 'border-b-0'"
  >
    <td
      :class="cellPadding"
      class="py-2"
    >
      <div
        class="flex min-w-0 items-center gap-2"
        :class="compact ? 'w-28' : ''"
      >
        <ItemIcon
          v-if="row.image"
          :src="row.image"
          :alt="row.name"
          class="size-6 shrink-0 object-contain"
          loading="lazy"
        />
        <NuxtLink
          v-if="link"
          :to="link"
          :class="compact ? 'min-w-0 break-words whitespace-normal' : 'max-w-48 truncate'"
          class="text-highlighted hover:underline"
        >
          {{ row.name }}
        </NuxtLink>
        <span
          v-else
          :class="compact ? 'min-w-0 break-words whitespace-normal' : 'max-w-48 truncate'"
          class="text-highlighted"
        >{{ row.name }}</span>
      </div>
    </td>
    <td
      v-if="columns.has('cycle')"
      :class="cellPadding"
      class="py-2 text-xs text-muted"
    >
      <ArbitrageLoopSteps
        v-bind="steps"
        @toggle="emit('toggle')"
      />
    </td>
    <td
      :class="cellPadding"
      class="py-2 text-right tabular-nums"
    >
      <span
        class="text-xs text-muted"
        :class="compact ? 'block' : 'mr-1'"
      >{{ amount(loop.start) }} →</span>
      <span class="text-highlighted">{{ amount(loop.start * loop.factor) }}</span>
      <span
        class="text-xs"
        :class="[compact ? 'block' : 'ml-1', loop.factor < 1 ? 'text-error' : 'text-dimmed']"
      >{{ percent((loop.factor - 1) * 100) }}</span>
      <span
        v-if="showExact && loop.plan"
        class="block text-[11px] text-dimmed"
        :class="compact ? 'whitespace-normal' : ''"
      >{{ t('arbitrage.plan.exactShort', { value: percent((loop.exactFactor - 1) * 100) }) }}</span>
    </td>
    <td
      v-if="columns.has('gold')"
      :class="cellPadding"
      class="py-2 text-right tabular-nums"
    >
      <GoldFee
        v-if="loop.gold !== null"
        :trades="tradesForGold(row.name, loop.trades)"
        show-total
      />
      <span
        v-else
        class="text-dimmed"
      >–</span>
      <span
        v-if="loop.profitPerGold !== null"
        class="block text-[11px] text-dimmed"
      >{{ t('arbitrage.profitPerGold', { value: amount(loop.profitPerGold), base: baseLabel, unit: amount(GOLD_PROFIT_UNIT) }) }}</span>
    </td>
    <td
      class="py-2 text-right font-medium tabular-nums"
      :class="[cellPadding, excessClass(row.excess)]"
    >
      {{ points(row.excess) }}
    </td>
    <td
      v-if="columns.has('direct')"
      :class="cellPadding"
      class="py-2 text-right tabular-nums"
    >
      {{ amount(row.direct) }}
      <span
        v-if="row.usesLatest && settings.window > 1"
        class="block text-[11px] text-dimmed"
      >{{ t('arbitrage.latestRate', { value: amount(row.loopDirect) }) }}</span>
    </td>
    <td
      v-if="columns.has('indirect')"
      :class="cellPadding"
      class="py-2 text-right tabular-nums text-muted"
    >
      {{ amount(row.indirect) }}
      <span
        v-if="row.usesLatest && settings.window > 1"
        class="block text-[11px] text-dimmed"
      >{{ t('arbitrage.latestRate', { value: amount(row.loopIndirect) }) }}</span>
    </td>
    <td
      v-if="columns.has('deviation')"
      :class="cellPadding"
      class="py-2 text-right tabular-nums text-muted"
    >
      {{ percent(row.deviation) }}
    </td>
    <td
      v-if="columns.has('volume')"
      :class="cellPadding"
      class="py-2 text-right tabular-nums text-muted"
    >
      {{ amount(arbitrageMinVolume(row)) }}
    </td>
    <td
      v-if="columns.has('span')"
      :class="cellPadding"
      class="py-2 text-right tabular-nums text-muted"
    >
      {{ row.spanDirect === null ? '–' : `${amount(row.spanDirect)}×` }} / {{ row.spanLeg === null ? '–' : `${amount(row.spanLeg)}×` }}
    </td>
    <td
      v-if="columns.has('history')"
      :class="cellPadding"
      class="py-2"
    >
      <div
        class="flex items-center gap-2"
        :aria-label="t(row.excess < 0 ? 'arbitrage.historyLabelWorse' : 'arbitrage.historyLabel', { streak: row.streak, windows: row.history.length })"
      >
        <ArbitrageHistoryBoxes :cells="historyCells" />
        <span
          class="text-xs tabular-nums"
          :class="signedStreak(row) >= 3 ? 'font-semibold text-highlighted' : 'text-dimmed'"
        >{{ row.streak ? `${row.streak}×` : '' }}</span>
      </div>
    </td>
  </tr>
  <tr
    v-if="!columns.has('cycle')"
    class="border-t-0"
  >
    <td
      :colspan="columns.size"
      class="pb-2 text-xs text-muted"
      :class="compact ? 'px-3' : 'px-4'"
    >
      <ArbitrageLoopSteps
        v-bind="steps"
        wrap
        @toggle="emit('toggle')"
      />
    </td>
  </tr>
  <tr
    v-if="detail"
    :id="detailId"
    class="border-t-0"
  >
    <td
      :colspan="columns.size"
      class="bg-accented/20 py-3"
      :class="compact ? 'px-3' : 'px-4'"
    >
      <ArbitrageStepMarkets
        v-bind="detail"
        v-model:exact="showExact"
        @amount="customize({ amount: $event })"
        @step="stepAmount($event)"
        @rate="setOwnRate"
        @reset="emit('customize', null)"
      />
    </td>
  </tr>
</template>
