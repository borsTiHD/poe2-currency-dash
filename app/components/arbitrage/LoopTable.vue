<script setup lang="ts">
import type { GggArbitrageResponse } from '~~/shared/types/poe'
import { ARBITRAGE_PAGE_SIZE, GOLD_PROFIT_UNIT, arbitrageRowKey } from '~/utils/arbitrage'
import type { ArbitrageSettings } from '~/utils/arbitrage'
import type { ArbitrageLoopRow, CustomLoop } from '~/utils/arbitragePlan'
import type { ArbitrageIssue } from '~/utils/arbitrageMarket'
import { formatArbitrageAmount } from '~/utils/arbitrageFormat'
import { currencyDetailLink } from '~/utils/routes'
import { ARBITRAGE_TABLE_FIT, fitColumns, type ArbitrageColumnId } from '~/utils/tableColumns'

const props = defineProps<{
  /** Filtered and sorted; the table only shows them in parts. */
  rows: ArbitrageLoopRow[]
  data?: GggArbitrageResponse
  /** Doubts about a loop by `arbitrageRowKey`. */
  issues: Map<string, ArbitrageIssue[]>
  league: string
  loading: boolean
  failed: boolean
}>()

const settings = defineModel<ArbitrageSettings>('settings', { required: true })

const { t, locale } = useI18n()

const limit = ref(ARBITRAGE_PAGE_SIZE)
watch([() => props.league, () => settings.value.base, () => settings.value.window, () => settings.value.via, () => settings.value.query, () => settings.value.sort], () => {
  limit.value = ARBITRAGE_PAGE_SIZE
})
const visibleRows = computed(() => props.rows.slice(0, limit.value))

const expandedRows = ref(new Set<string>())

function toggleRow(key: string) {
  if (!expandedRows.value.delete(key)) expandedRows.value.add(key)
}

/** Changes a visitor made to single loops; kept only until the page, league or base currency changes. */
const customLoops = ref(new Map<string, CustomLoop>())
watch([() => props.league, () => settings.value.base], () => customLoops.value.clear())

function customize(key: string, loop: CustomLoop | null) {
  if (loop) customLoops.value.set(key, loop)
  else customLoops.value.delete(key)
}

const SIMPLE_COLUMNS: ArbitrageColumnId[] = ['item', 'cycle', 'result', 'gold', 'excess', 'history']
const DETAIL_COLUMNS: ArbitrageColumnId[] = ['item', 'cycle', 'result', 'gold', 'excess', 'direct', 'indirect', 'deviation', 'volume', 'span', 'history']
const LEFT_COLUMNS: ArbitrageColumnId[] = ['item', 'cycle', 'history']
const tableContainer = useTemplateRef<HTMLElement>('tableContainer')
const tableWidth = useElementWidth(tableContainer)
const columnIds = computed(() => settings.value.view === 'detail' ? DETAIL_COLUMNS : SIMPLE_COLUMNS)
const fitted = computed(() => fitColumns(columnIds.value, tableWidth.value, ARBITRAGE_TABLE_FIT))
const visibleColumns = computed(() => columnIds.value.filter(id => !fitted.value.dropped.includes(id)))
const visibleColumnSet = computed(() => new Set(visibleColumns.value))
const droppedColumns = computed(() => fitted.value.dropped.filter(id => id !== 'cycle'))
const cellPadding = computed(() => fitted.value.compact ? 'px-1.5 first:pl-3 last:pr-3' : 'px-2.5 first:pl-4 last:pr-4')

const columnLabels = computed<Record<ArbitrageColumnId, string>>(() => {
  const base = t(`arbitrage.currency.${settings.value.base}`)
  return {
    item: t('arbitrage.columns.item'),
    cycle: t('arbitrage.columns.cycle'),
    result: t('arbitrage.columns.result', { base }),
    gold: t('arbitrage.columns.gold'),
    excess: t('arbitrage.columns.excess'),
    direct: t('arbitrage.columns.direct', { base }),
    indirect: t('arbitrage.columns.indirect', { base }),
    deviation: t('arbitrage.columns.deviation'),
    volume: t('arbitrage.columns.volume', { base }),
    span: t('arbitrage.columns.span'),
    history: t('arbitrage.columns.history')
  }
})
const columnHints = computed<Partial<Record<ArbitrageColumnId, string>>>(() => ({
  result: t('arbitrage.columns.resultHint'),
  gold: t('arbitrage.columns.goldHint', { unit: formatArbitrageAmount(GOLD_PROFIT_UNIT, locale.value), base: t(`arbitrage.currency.${settings.value.base}`) }),
  excess: t('arbitrage.columns.excessHint'),
  deviation: t('arbitrage.columns.deviationHint'),
  volume: t('arbitrage.columns.volumeHint'),
  span: t('arbitrage.columns.spanHint'),
  history: t('arbitrage.columns.historyHint', { limit: settings.value.streakMin })
}))

function linkFor(row: ArbitrageLoopRow) {
  return row.id && row.type ? currencyDetailLink(row.id, { league: props.league, type: row.type }) : undefined
}
</script>

<template>
  <div
    v-if="loading"
    class="px-4 py-10 text-center text-sm text-muted"
  >
    {{ t('common.loading') }}
  </div>
  <div
    v-else-if="failed"
    class="px-4 py-10 text-center text-sm text-error"
  >
    {{ t('arbitrage.loadError') }}
  </div>
  <div
    v-else-if="!data || !rows.length"
    class="px-4 py-10 text-center text-sm text-muted"
  >
    {{ t('arbitrage.noRows') }}
  </div>
  <div
    v-else
    ref="tableContainer"
    class="overflow-x-auto"
  >
    <table class="w-full text-sm">
      <thead class="border-b border-default text-left font-condensed text-[11px] tracking-[0.1em] text-muted uppercase">
        <tr>
          <th
            v-for="id in visibleColumns"
            :key="id"
            :class="[cellPadding, LEFT_COLUMNS.includes(id) ? '' : 'text-right']"
            class="py-2 font-semibold"
          >
            <UTooltip
              v-if="columnHints[id]"
              :text="columnHints[id]"
            >
              <span class="cursor-help">{{ columnLabels[id] }}</span>
            </UTooltip>
            <template v-else>
              {{ columnLabels[id] }}
            </template>
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-default">
        <ArbitrageLoopRow
          v-for="row in visibleRows"
          :key="arbitrageRowKey(row)"
          v-model:exact="settings.showExact"
          :row="row"
          :data="data"
          :settings="settings"
          :issues="issues.get(arbitrageRowKey(row)) ?? []"
          :custom-loop="customLoops.get(arbitrageRowKey(row))"
          :expanded="expandedRows.has(arbitrageRowKey(row))"
          :link="linkFor(row)"
          :columns="visibleColumnSet"
          :cell-padding="cellPadding"
          :compact="fitted.compact"
          @toggle="toggleRow(arbitrageRowKey(row))"
          @customize="customize(arbitrageRowKey(row), $event)"
        />
      </tbody>
    </table>
    <LayoutColumnsDropped
      :columns="droppedColumns"
      :labels="columnLabels"
    />
    <div
      v-if="rows.length > visibleRows.length"
      class="border-t border-default px-4 py-3 text-center"
    >
      <UButton
        color="neutral"
        variant="ghost"
        size="sm"
        @click="limit += ARBITRAGE_PAGE_SIZE"
      >
        {{ t('arbitrage.showMore', { count: rows.length - visibleRows.length }) }}
      </UButton>
    </div>
  </div>
</template>
