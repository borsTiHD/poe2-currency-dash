<script setup lang="ts">
import type { GoldTrade } from '~~/shared/utils/goldFees'
import { sumGoldFees } from '~~/shared/utils/goldFees'
import { knownTradeGoldFee } from '~~/shared/utils/goldFeeTable'
import { formatArbitrageAmount } from '~/utils/arbitrageFormat'
import { GOLD_FEE_SOURCE_NAME, GOLD_FEE_SOURCE_PAGE_URL } from '~~/shared/types/constants'

const props = withDefaults(defineProps<{
  /** Trades in order; one trade = give one item, get another. */
  trades: GoldTrade[]
  /** Show the estimated total next to the icon. */
  showTotal?: boolean
}>(), { showTotal: false })

const { t, locale } = useI18n()

const rows = computed(() => props.trades.map(trade => ({ trade, fee: knownTradeGoldFee(trade) })))
const total = computed(() => sumGoldFees(rows.value.map(row => row.fee)))
const known = computed(() => total.value.byReceived !== null || total.value.byGiven !== null)

function gold(value: number | null): string {
  return value === null ? '?' : formatArbitrageAmount(Math.round(value), locale.value)
}

function amount(value: number): string {
  return formatArbitrageAmount(value, locale.value)
}
</script>

<template>
  <UPopover
    v-if="known"
    mode="hover"
    :open-delay="150"
  >
    <button
      type="button"
      class="relative z-10 inline-flex shrink-0 items-center gap-0.5 rounded-sm text-[11px] text-warning tabular-nums hover:opacity-80 focus-visible:outline-2 focus-visible:outline-primary"
      :aria-label="t('goldFee.label', { gold: gold(total.byReceived) })"
      @click.stop.prevent
    >
      <UIcon
        name="i-lucide-coins"
        class="size-3.5"
      />
      <span v-if="showTotal">{{ gold(total.byReceived) }}</span>
    </button>
    <template #content>
      <div class="max-w-xs space-y-2 p-3 text-xs leading-5">
        <p class="font-semibold text-highlighted">
          {{ t('goldFee.title') }}
        </p>
        <ul class="space-y-1">
          <li
            v-for="(row, index) in rows"
            :key="index"
            class="flex justify-between gap-4"
          >
            <span class="text-muted">{{ t('goldFee.trade', { give: `${amount(row.trade.give.amount)} ${row.trade.give.name}`, get: `${amount(row.trade.get.amount)} ${row.trade.get.name}` }) }}</span>
            <span class="shrink-0 font-medium text-warning tabular-nums">{{ gold(row.fee.byReceived) }}</span>
          </li>
        </ul>
        <p
          v-if="rows.length > 1"
          class="flex justify-between gap-4 border-t border-default pt-1 font-semibold text-highlighted"
        >
          <span>{{ t('goldFee.total') }}</span>
          <span class="tabular-nums">{{ gold(total.byReceived) }}</span>
        </p>
        <p class="text-dimmed">
          {{ t('goldFee.rule', { alternative: gold(total.byGiven) }) }}
        </p>
        <p class="text-dimmed">
          {{ t('goldFee.source') }}
          <ULink
            :to="GOLD_FEE_SOURCE_PAGE_URL"
            target="_blank"
            rel="noopener noreferrer"
            class="underline hover:text-highlighted"
          >{{ GOLD_FEE_SOURCE_NAME }}</ULink>
        </p>
      </div>
    </template>
  </UPopover>
</template>
