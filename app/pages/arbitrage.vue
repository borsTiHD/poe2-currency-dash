<script setup lang="ts">
import { DATA_INFO_NAV_LINK } from '~/utils/navigation'
import type { GggArbitrageCurrency } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { sumGoldFees } from '~~/shared/utils/goldFees'
import { knownTradeGoldFee } from '~~/shared/utils/goldFeeTable'
import { useGggArbitrage, useLeagues } from '~/composables/usePoeApi'
import {
  ARBITRAGE_CURRENCIES,
  ARBITRAGE_DEFAULTS,
  ARBITRAGE_DRIFT_LIMIT,
  ARBITRAGE_PAGE_SIZE,
  ARBITRAGE_WINDOWS,
  GOLD_PROFIT_UNIT,
  addArbitrageGold,
  arbitrageHistoryCell,
  arbitrageBreakEven,
  arbitrageMinVolume,
  arbitrageQuery,
  enrichArbitrageRows,
  filterArbitrageGold,
  filterArbitrageRows,
  mainRate,
  newestMainRates,
  parseArbitrageQuery,
  profitPerGold,
  searchArbitrageRows,
  signedStreak,
  sortArbitrageRows
} from '~/utils/arbitrage'
import type { ArbitrageBreakEven, ArbitrageGold, ArbitrageHistoryCell, ArbitrageLoopStep, ArbitrageRates, ArbitrageRow, ArbitrageSettings } from '~/utils/arbitrage'
import {
  LOOP_PLAN_TOLERANCE,
  arbitrageTrades,
  changeLoop,
  nextLoopPlan,
  planArbitrageRows,
  planTrades,
  resolveLoop
} from '~/utils/arbitragePlan'
import type { ArbitrageTrade, CustomLoop, LoopChange, LoopPlan, LoopRates, PlannedArbitrageRow } from '~/utils/arbitragePlan'
import { arbitrageIssues, arbitrageStepMarkets, countArbitrageIssues } from '~/utils/arbitrageMarket'
import type { ArbitrageIssue } from '~/utils/arbitrageMarket'
import { formatArbitrageAmount, formatArbitragePercent } from '~/utils/arbitrageFormat'
import { currencyDetailLink } from '~/utils/routes'
import { ARBITRAGE_TABLE_FIT, fitColumns, type ArbitrageColumnId } from '~/utils/tableColumns'
import { compareText } from '~/utils/sort'

type ArbitrageGoldPlannedRow = PlannedArbitrageRow & ArbitrageGold

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const { league, settingsLoaded } = useDashboardSettings()
const { gggExchangeEnabled, loaded: featuresLoaded } = useAppFeatures()
const demoBuild = useDemoBuild()
const leaguesQuery = useLeagues()

const settings = reactive<ArbitrageSettings>({ ...ARBITRAGE_DEFAULTS })
const limit = ref(ARBITRAGE_PAGE_SIZE)
const queryApplied = ref(false)
const showFilters = ref(false)

function applyQuery() {
  Object.assign(settings, parseArbitrageQuery(route.query))
  if (typeof route.query.league === 'string' && route.query.league) league.value = route.query.league
  showFilters.value = settings.minVolume !== ARBITRAGE_DEFAULTS.minVolume
    || settings.minPrice !== ARBITRAGE_DEFAULTS.minPrice
    || settings.maxSpan !== ARBITRAGE_DEFAULTS.maxSpan
    || settings.streakMin !== ARBITRAGE_DEFAULTS.streakMin
    || settings.maxGold !== ARBITRAGE_DEFAULTS.maxGold
    || settings.minUnits !== ARBITRAGE_DEFAULTS.minUnits
    || settings.minHours !== ARBITRAGE_DEFAULTS.minHours
}

// First for the server render and hydration, then again over the stored settings.
applyQuery()
watch(settingsLoaded, (loaded) => {
  if (!loaded || queryApplied.value) return
  applyQuery()
  queryApplied.value = true
})

watch([leaguesQuery.data, queryApplied], () => {
  const leagues = leaguesQuery.data.value
  if (!queryApplied.value || !leagues?.length) return
  if (league.value && leagues.some(l => l.name === league.value)) return
  const current = leagues.filter(l => l.isCurrent)
  league.value = (current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0] ?? leagues[0])?.name ?? ''
}, { immediate: true })

watch([queryApplied, league, () => ({ ...settings })], () => {
  if (!queryApplied.value) return
  router.replace({ query: { ...(league.value ? { league: league.value } : {}), ...arbitrageQuery(settings) } })
}, { deep: true })

watch([league, () => settings.base, () => settings.window, () => settings.via, () => settings.query, () => settings.sort], () => {
  limit.value = ARBITRAGE_PAGE_SIZE
})

const base = computed(() => settings.base)
const windowHours = computed(() => settings.window)
const enabled = computed(() => queryApplied.value && gggExchangeEnabled.value)
const arbitrageQueryState = useGggArbitrage(league, base, windowHours, enabled)
const data = computed(() => arbitrageQueryState.currentData.value)
const loading = computed(() => !data.value && !arbitrageQueryState.error.value)
const rates = computed<ArbitrageRates>(() => ({ window: data.value?.reference ?? null, latest: data.value?.latestReference ?? null }))
const lastRates = ref(newestMainRates(rates.value))
watch(rates, (value) => {
  const newest = newestMainRates(value)
  if (newest) lastRates.value = newest
})

function niceNumber(value: number): number {
  return value >= 1 ? Number(value.toPrecision(2)) : Number(value.toPrecision(1))
}

watch(() => settings.base, (next, previous) => {
  if (settings.via === next) settings.via = 'all'
  const rate = lastRates.value ? mainRate(lastRates.value, previous, next) : null
  if (!rate || !queryApplied.value) return
  if (settings.minVolume) settings.minVolume = niceNumber(settings.minVolume * rate)
  if (settings.minPrice) settings.minPrice = niceNumber(settings.minPrice * rate)
  settings.amount = Math.max(1, Math.round(niceNumber(settings.amount * rate)))
})

const qualityRows = computed(() => filterArbitrageRows(data.value?.rows ?? [], settings))
const issuesByRow = computed(() => new Map(qualityRows.value.map(row => [rowKey(row), arbitrageIssues(row, settings, data.value?.statsHours ?? 0)])))
const implausible = computed(() => [...issuesByRow.value.values()].filter(issues => issues.length))
const implausibleReasons = computed(() => countArbitrageIssues(implausible.value))
const plausibleRows = computed(() => settings.plausibleOnly ? qualityRows.value.filter(row => !rowIssues(row).length) : qualityRows.value)
const enrichedRows = computed(() => enrichArbitrageRows(plausibleRows.value, settings.streakMin))
const plannedRows = computed(() => planArbitrageRows(enrichedRows.value, settings.base, rates.value, settings.autoAmount ? null : settings.amount))

function rowKey(row: Pick<ArbitrageRow, 'metadataId' | 'via'>): string {
  return `${row.metadataId}|${row.via}`
}

function rowIssues(row: Pick<ArbitrageRow, 'metadataId' | 'via'>): ArbitrageIssue[] {
  return issuesByRow.value.get(rowKey(row)) ?? []
}

const expandedRows = ref(new Set<string>())

function toggleRow(row: ArbitrageRow) {
  const key = rowKey(row)
  if (!expandedRows.value.delete(key)) expandedRows.value.add(key)
}

/** Changes a visitor made to single loops; kept only until the page, league or base currency changes. */
const customLoops = ref(new Map<string, CustomLoop>())
watch([league, () => settings.base], () => customLoops.value.clear())

const goldRows = computed(() => filterArbitrageGold(addArbitrageGold(plannedRows.value, row => tradesGold(row, rowTrades(row, row.plan)), row => row.startAmount * (row.resultFactor - 1)), settings.maxGold))
const tableRows = computed(() => sortArbitrageRows(searchArbitrageRows(goldRows.value, settings.query), settings.sort))
const visibleRows = computed(() => tableRows.value.slice(0, limit.value))
const notableCount = computed(() => goldRows.value.filter(row => signedStreak(row) >= 3).length)

const baseLabel = computed(() => t(`arbitrage.currency.${settings.base}`))
const leagueOptions = computed(() => (leaguesQuery.data.value ?? [])
  .map(l => ({ label: l.isCurrent ? t('common.currentLeague', { name: l.name }) : l.name, value: l.name }))
  .sort((a, b) => compareText(a.value, b.value)))
const windowOptions = computed(() => ARBITRAGE_WINDOWS.map(value => ({ label: t('arbitrage.windowOption', { hours: value }), value })))
const viaOptions = computed(() => [
  { label: t('arbitrage.viaAll'), value: 'all' },
  ...ARBITRAGE_CURRENCIES.filter(currency => currency !== settings.base).map(currency => ({
    label: t('arbitrage.viaCurrency', { currency: t(`arbitrage.currency.${currency}`) }),
    value: currency,
    avatar: { src: TYPICAL_CURRENCY_META[currency].image, alt: TYPICAL_CURRENCY_META[currency].name }
  }))
])
const sortOptions = computed(() => [
  { label: t('arbitrage.sort.excess'), value: 'excess' },
  { label: t('arbitrage.sort.streak'), value: 'streak' },
  { label: t('arbitrage.sort.profit'), value: 'profit' },
  { label: t('arbitrage.sort.volume'), value: 'volume' },
  { label: t('arbitrage.sort.profitPerGold'), value: 'profitPerGold' },
  { label: t('arbitrage.sort.gold'), value: 'gold' }
])
const viewOptions = computed(() => [
  { label: t('arbitrage.view.simple'), value: 'simple' },
  { label: t('arbitrage.view.detail'), value: 'detail' }
])

const darkScope = 'dark'
const fieldLabel = 'mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase'

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString(locale.value, { dateStyle: 'short', timeStyle: 'short' })
}

const windowLabel = computed(() => {
  const value = data.value
  if (!value?.windowStart || value.latestHour === null) return '–'
  return t('arbitrage.windowRange', { from: formatTime(value.windowStart), to: formatTime(value.latestHour + 3_600_000), hours: value.windowHours })
})

const latestLabel = computed(() => {
  const hour = data.value?.latestHour
  if (hour === null || hour === undefined) return '–'
  return t('arbitrage.latestRange', { from: formatTime(hour), to: new Date(hour + 3_600_000).toLocaleTimeString(locale.value, { timeStyle: 'short' }) })
})
const mainRatesLabel = computed(() => newestMainRates(rates.value) === rates.value.latest ? latestLabel.value : windowLabel.value)

function amount(value: number): string {
  return formatArbitrageAmount(value, locale.value)
}

function percent(value: number | null | undefined): string {
  return formatArbitragePercent(value, locale.value)
}

function points(value: number): string {
  return formatArbitragePercent(value, locale.value, t('arbitrage.pointsSuffix'))
}

function excessClass(value: number): string {
  if (Math.abs(value) <= settings.streakMin) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}

function historyCells(row: ArbitrageRow): ArbitrageHistoryCell[] {
  return row.excessHistory.map(value => arbitrageHistoryCell(value, settings.streakMin)).reverse()
}

const HISTORY_LEGEND: ArbitrageHistoryCell[] = ['better', 'worse', 'usual', 'none']
const HISTORY_EXAMPLE: ArbitrageHistoryCell[] = ['usual', 'worse', 'usual', 'better', 'better', 'better']

function currencyName(currency: GggArbitrageCurrency): string {
  return t(`arbitrage.currency.${currency}`)
}

function cycleText(row: ArbitrageRow): string {
  return row.buyViaDetour
    ? t('arbitrage.cycleViaDetour', { via: currencyName(row.via), base: baseLabel.value })
    : t('arbitrage.cycleDirect', { via: currencyName(row.via), base: baseLabel.value })
}

function rowTrades(row: PlannedArbitrageRow, plan: LoopPlan | null): ArbitrageTrade[] {
  if (!row.unitSteps) return []
  return plan ? planTrades(row.unitSteps, plan) : arbitrageTrades(row.unitSteps.map(step => ({ ...step, amount: step.amount * row.startAmount })))
}

function goldTrades(row: PlannedArbitrageRow, trades: ArbitrageTrade[]) {
  const entry = (step: ArbitrageLoopStep) => ({ name: step.kind === 'item' ? row.name : TYPICAL_CURRENCY_META[step.currency].name, amount: step.amount })
  return trades.map(({ from, to }) => ({ give: entry(from), get: entry(to) }))
}

function tradesGold(row: PlannedArbitrageRow, trades: ArbitrageTrade[]): number | null {
  return trades.length ? sumGoldFees(goldTrades(row, trades).map(knownTradeGoldFee)).byReceived : null
}

interface ShownLoop {
  custom: CustomLoop | undefined
  rates: LoopRates | null
  /** Plan of the row, null when its amount is too small for whole units. */
  plan: LoopPlan | null
  /** Plan of the detail row, always in whole units. */
  detail: LoopPlan | null
  trades: ArbitrageTrade[]
  start: number
  factor: number
  exactFactor: number
  gold: number | null
  profitPerGold: number | null
}

function customOf(row: ArbitrageRow): CustomLoop | undefined {
  const custom = customLoops.value.get(rowKey(row))
  return custom?.buyViaDetour === row.buyViaDetour ? custom : undefined
}

function shownLoop(row: ArbitrageGoldPlannedRow): ShownLoop {
  const custom = customOf(row)
  const loop = row.loopRates ? resolveLoop(row.loopRates, custom, settings.autoAmount ? null : settings.amount) : null
  const plan = loop?.plan ?? null
  const trades = rowTrades(row, plan)
  const start = plan?.start ?? row.startAmount
  const factor = plan ? plan.end / plan.start : row.cycleFactor
  const gold = custom ? tradesGold(row, trades) : row.gold
  return {
    custom,
    rates: loop?.rates ?? null,
    plan,
    detail: loop?.detail ?? null,
    trades,
    start,
    factor,
    exactFactor: plan ? plan.exactGain + 1 : row.cycleFactor,
    gold,
    profitPerGold: custom ? profitPerGold(start * (factor - 1), gold) : row.profitPerGold
  }
}

const shownRows = computed(() => visibleRows.value.map(row => ({ row, loop: shownLoop(row) })))

function customize(row: PlannedArbitrageRow, change: Partial<LoopChange>) {
  const next = changeLoop(customOf(row), change)
  if (next) customLoops.value.set(rowKey(row), { ...next, buyViaDetour: row.buyViaDetour })
  else customLoops.value.delete(rowKey(row))
}

function setOwnRate(row: PlannedArbitrageRow, index: number, value: number | null) {
  const rates = [...customOf(row)?.rates ?? [null, null, null]] as CustomLoop['rates']
  rates[index] = value
  customize(row, { rates })
}

function stepAmount(row: PlannedArbitrageRow, loop: ShownLoop, direction: 1 | -1) {
  const next = loop.rates && loop.detail ? nextLoopPlan(loop.rates, loop.detail.start, direction) : null
  if (next) customize(row, { amount: next.start })
}

function stepImage(step: ArbitrageLoopStep, row: ArbitrageRow): string | undefined {
  return step.kind === 'item' ? row.image : TYPICAL_CURRENCY_META[step.currency].image
}

function stepName(step: ArbitrageLoopStep, row: ArbitrageRow): string {
  return step.kind === 'item' ? row.name : currencyName(step.currency)
}

function detailId(row: ArbitrageRow): string {
  return `loop-${rowKey(row).replace(/[^\w-]+/g, '-')}`
}

function isMoving(row: ArbitrageRow): boolean {
  return row.drift !== null && Math.abs(row.drift) > ARBITRAGE_DRIFT_LIMIT
}

/** A price per item, or for cheap items how many of them one unit of the currency has to buy. */
function breakEvenText(limit: ArbitrageBreakEven): string {
  return limit.maxPrice < 1
    ? t('arbitrage.breakEvenItems', { amount: amount(limit.minItems), currency: currencyName(limit.currency) })
    : t('arbitrage.breakEvenPrice', { price: amount(limit.maxPrice), currency: currencyName(limit.currency) })
}

function rateNotes(row: ArbitrageRow, limit: ArbitrageBreakEven | null): string[] {
  const notes: string[] = []
  if (limit) {
    notes.push(t('arbitrage.breakEvenHint', { price: amount(limit.maxPrice), currency: currencyName(limit.currency), item: row.name }))
  }
  if (!row.usesLatest) notes.push(t('arbitrage.windowRateHint', { hours: settings.window }))
  else if (isMoving(row)) {
    notes.push(t('arbitrage.driftHint', {
      hours: settings.window,
      direct: percent((row.loopDirect / row.direct - 1) * 100),
      indirect: percent((row.loopIndirect / row.indirect - 1) * 100)
    }))
  }
  return notes
}

function stepMarkets(row: ArbitrageRow, trades: ArbitrageTrade[]) {
  const value = data.value
  if (!value) return []
  return arbitrageStepMarkets(row, trades, settings.base, value, value.reference ? mainRate(value.reference, row.via, settings.base) : null)
}

function warningText(row: ArbitrageRow): string | undefined {
  const issues = rowIssues(row)
  if (issues.length) return `${t(`arbitrage.issues.${issues[0]}`)}${issues.length > 1 ? ` +${issues.length - 1}` : ''}`
  return isMoving(row) ? percent(row.drift) : undefined
}

function detailView(row: ArbitrageGoldPlannedRow, loop: ShownLoop) {
  if (!loop.detail || !loop.rates || !row.loopRates) return null
  const trades = rowTrades(row, loop.detail)
  return {
    markets: stepMarkets(row, trades),
    item: { name: row.name, image: row.image },
    base: settings.base,
    statsHours: data.value?.statsHours ?? 0,
    issues: rowIssues(row),
    notes: rateNotes(row, arbitrageBreakEven(trades)),
    plan: loop.detail,
    averageRates: row.loopRates,
    ownRates: loop.custom?.rates ?? [null, null, null],
    customized: loop.custom !== undefined,
    raised: loop.plan === null,
    canDecrease: nextLoopPlan(loop.rates, loop.detail.start, -1) !== null,
    canIncrease: nextLoopPlan(loop.rates, loop.detail.start, 1) !== null
  }
}

function loopView(row: ArbitrageRow, loop: ShownLoop) {
  const { trades, plan, detail } = loop
  const limit = arbitrageBreakEven(trades)
  const notes = [
    ...(row.usesLatest ? [] : [t('arbitrage.windowRate', { hours: settings.window })]),
    ...(trades.length && !plan ? [t('arbitrage.plan.tooSmall')] : [])
  ]
  const steps = trades.length ? [trades[0]!.from, ...trades.map(trade => trade.to)] : null
  return {
    steps: steps?.map((step, index) => {
      const shown = amount(step.amount)
      const exact = settings.showExact && plan && index > 0 ? amount(plan.trades[index - 1]!.exact) : shown
      return { name: stepName(step, row), image: stepImage(step, row), amount: shown, isItem: step.kind === 'item', ...(exact === shown ? {} : { exact }) }
    }) ?? null,
    levels: detail ? stepMarkets(row, planTrades(steps!, detail)).map(market => market.level) : [],
    expanded: expandedRows.value.has(rowKey(row)),
    controls: detailId(row),
    text: limit ? breakEvenText(limit) : cycleText(row),
    warning: warningText(row),
    customized: loop.custom !== undefined,
    ...(notes.length ? { note: notes.join(' · ') } : {})
  }
}

const SIMPLE_COLUMNS: ArbitrageColumnId[] = ['item', 'cycle', 'result', 'gold', 'excess', 'history']
const DETAIL_COLUMNS: ArbitrageColumnId[] = ['item', 'cycle', 'result', 'gold', 'excess', 'direct', 'indirect', 'deviation', 'volume', 'span', 'history']
const tableContainer = useTemplateRef<HTMLElement>('tableContainer')
const tableWidth = useElementWidth(tableContainer)
const columnIds = computed(() => settings.view === 'detail' ? DETAIL_COLUMNS : SIMPLE_COLUMNS)
const fitted = computed(() => fitColumns(columnIds.value, tableWidth.value, ARBITRAGE_TABLE_FIT))
const compact = computed(() => fitted.value.compact)
const visibleColumns = computed(() => new Set(columnIds.value.filter(id => !fitted.value.dropped.includes(id))))
const shows = (id: ArbitrageColumnId) => visibleColumns.value.has(id)
const droppedColumns = computed(() => fitted.value.dropped.filter(id => id !== 'cycle'))
const columnLabels = computed(() => ({
  gold: t('arbitrage.columns.gold'),
  direct: t('arbitrage.columns.direct', { base: baseLabel.value }),
  indirect: t('arbitrage.columns.indirect', { base: baseLabel.value }),
  deviation: t('arbitrage.columns.deviation'),
  volume: t('arbitrage.columns.volume', { base: baseLabel.value }),
  span: t('arbitrage.columns.span'),
  history: t('arbitrage.columns.history')
}))
const cellPadding = computed(() => compact.value ? 'px-1.5 first:pl-3 last:pr-3' : 'px-2.5 first:pl-4 last:pr-4')

function linkFor(row: ArbitrageRow) {
  return row.id && row.type ? currencyDetailLink(row.id, { league: league.value, type: row.type }) : undefined
}

function resetSettings() {
  Object.assign(settings, { ...ARBITRAGE_DEFAULTS })
}

const statusText = computed(() => {
  if (featuresLoaded.value && !gggExchangeEnabled.value) return t('arbitrage.statusDisabled')
  const status = data.value?.status
  if (status === 'disabled') return t('arbitrage.statusDisabled')
  if (status === 'notRecorded') return t('arbitrage.statusNotRecorded')
  if (status === 'empty') return t('arbitrage.statusEmpty')
  return null
})

useSeoMeta({
  title: () => t('meta.arbitrageTitle'),
  description: () => t('meta.arbitrageDescription')
})
</script>

<template>
  <div>
    <section
      :class="darkScope"
      class="border-b border-(--cabinet-rule) bg-(--cabinet-lining) text-default"
    >
      <UContainer class="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 py-6">
        <div class="max-w-2xl space-y-1.5">
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="font-condensed text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">
              {{ t('arbitrage.title') }}
            </h1>
            <UBadge
              color="warning"
              variant="subtle"
              icon="i-lucide-flask-conical"
            >
              {{ t('arbitrage.experimental') }}
            </UBadge>
          </div>
          <p class="text-sm leading-6 text-muted">
            {{ t('arbitrage.subtitle') }}
          </p>
        </div>
        <div class="w-full sm:w-72">
          <label :class="fieldLabel">{{ t('filters.league') }}</label>
          <USelectMenu
            v-model="league"
            :items="leagueOptions"
            value-key="value"
            label-key="label"
            :loading="leaguesQuery.isLoading.value"
            :placeholder="t('filters.selectLeague')"
            class="w-full"
          />
        </div>
      </UContainer>
    </section>

    <UContainer class="space-y-6 py-6 lg:py-8">
      <UAlert
        v-if="demoBuild"
        color="warning"
        variant="subtle"
        icon="i-lucide-flask-conical"
        :title="t('demoBuild.arbitrageTitle')"
        :description="t('demoBuild.arbitrageDescription')"
      />
      <p
        v-if="statusText"
        class="border border-default bg-elevated px-4 py-6 text-center text-sm text-muted"
      >
        {{ statusText }}
      </p>

      <template v-else>
        <ArbitrageMainCycle
          v-model:exact="settings.showExact"
          :rates="lastRates"
          :window-label="mainRatesLabel"
        />

        <section class="layout-hint border border-default bg-elevated px-4 py-4 sm:px-5">
          <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('arbitrage.howTo.title') }}
          </h2>
          <ol class="mt-3 grid gap-4 text-sm leading-6 text-muted md:grid-cols-3">
            <li
              v-for="step in 3"
              :key="step"
              class="flex gap-3"
            >
              <span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{{ step }}</span>
              <div class="min-w-0">
                <h3 class="font-medium text-highlighted">
                  {{ t(`arbitrage.howTo.step${step}Title`) }}
                </h3>
                <p>{{ t(`arbitrage.howTo.step${step}`, { base: baseLabel }) }}</p>
              </div>
            </li>
          </ol>
          <div class="mt-4 space-y-2 border-t border-default pt-3 text-xs leading-5 text-muted">
            <p>
              <span class="font-medium text-highlighted">{{ t('arbitrage.columns.history') }}:</span>
              {{ t('arbitrage.howTo.history', { hours: settings.window }) }}
            </p>
            <ul class="flex flex-wrap gap-x-5 gap-y-1.5">
              <li
                v-for="cell in HISTORY_LEGEND"
                :key="cell"
                class="flex items-center gap-1.5"
              >
                <ArbitrageHistoryBoxes :cells="[cell]" />
                {{ t(`arbitrage.howTo.cells.${cell}`) }}
              </li>
              <li class="flex items-center gap-1.5">
                <ArbitrageHistoryBoxes :cells="HISTORY_EXAMPLE" />
                <span class="font-semibold text-highlighted">3×</span>
                {{ t('arbitrage.howTo.example') }}
              </li>
            </ul>
          </div>
        </section>

        <section class="border border-default bg-elevated">
          <div class="grid gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2 sm:px-5 xl:grid-cols-4">
            <div>
              <span :class="fieldLabel">{{ t('arbitrage.base') }}</span>
              <div class="flex">
                <UButton
                  v-for="currency in ARBITRAGE_CURRENCIES"
                  :key="currency"
                  :color="settings.base === currency ? 'primary' : 'neutral'"
                  :variant="settings.base === currency ? 'soft' : 'outline'"
                  size="sm"
                  :avatar="{ src: TYPICAL_CURRENCY_META[currency].image, alt: TYPICAL_CURRENCY_META[currency].name }"
                  class="flex-1 justify-center rounded-none first:rounded-l-sm last:rounded-r-sm"
                  @click="settings.base = currency"
                >
                  {{ currencyName(currency) }}
                </UButton>
              </div>
            </div>
            <div>
              <label :class="fieldLabel">{{ t('arbitrage.window') }}</label>
              <USelect
                v-model="settings.window"
                :items="windowOptions"
                class="w-full"
              />
            </div>
            <div>
              <label :class="fieldLabel">{{ t('arbitrage.via') }}</label>
              <USelect
                v-model="settings.via"
                :items="viaOptions"
                class="w-full"
              />
            </div>
            <div>
              <label :class="fieldLabel">{{ t('arbitrage.amount', { base: baseLabel }) }}</label>
              <UFieldGroup class="w-full">
                <UTooltip :text="t('arbitrage.autoAmountHint', { tolerance: LOOP_PLAN_TOLERANCE * 100 })">
                  <UButton
                    :color="settings.autoAmount ? 'primary' : 'neutral'"
                    :variant="settings.autoAmount ? 'soft' : 'outline'"
                    icon="i-lucide-wand-sparkles"
                    :aria-pressed="settings.autoAmount"
                    @click="settings.autoAmount = !settings.autoAmount"
                  >
                    {{ t('arbitrage.cycle.auto') }}
                  </UButton>
                </UTooltip>
                <UInputNumber
                  v-if="!settings.autoAmount"
                  v-model="settings.amount"
                  :min="0.01"
                  :max="1000000000"
                  :step-snapping="false"
                  :format-options="{ maximumFractionDigits: 2 }"
                  :increment="false"
                  :decrement="false"
                  class="w-full"
                />
                <span
                  v-else
                  class="flex w-full items-center rounded-r-md border border-default px-2.5 text-xs text-muted"
                >{{ t('arbitrage.autoAmountActive') }}</span>
              </UFieldGroup>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-3 border-t border-default px-4 py-2 sm:px-5">
            <UButton
              color="neutral"
              variant="ghost"
              size="sm"
              :icon="showFilters ? 'i-lucide-chevron-up' : 'i-lucide-sliders-horizontal'"
              @click="showFilters = !showFilters"
            >
              {{ t('arbitrage.moreFilters') }}
            </UButton>
            <UButton
              color="neutral"
              variant="ghost"
              size="sm"
              icon="i-lucide-rotate-ccw"
              class="ml-auto"
              @click="resetSettings"
            >
              {{ t('arbitrage.reset') }}
            </UButton>
          </div>
          <div
            v-if="showFilters"
            class="grid gap-x-6 gap-y-4 border-t border-default px-4 py-4 sm:grid-cols-2 sm:px-5 lg:grid-cols-4"
          >
            <div
              v-for="field in (['minVolume', 'minPrice', 'maxSpan', 'minUnits', 'minHours', 'streakMin', 'maxGold'] as const)"
              :key="field"
            >
              <label :class="fieldLabel">{{ t(`arbitrage.filters.${field}`, { base: baseLabel }) }}</label>
              <UInputNumber
                v-model="settings[field]"
                :min="0"
                :step-snapping="false"
                :format-options="{ maximumFractionDigits: 2 }"
                :increment="false"
                :decrement="false"
                class="w-full"
              />
              <p class="mt-1 text-[11px] leading-4 text-dimmed">
                {{ t(`arbitrage.filters.${field}Hint`) }}
              </p>
            </div>
          </div>
        </section>

        <section class="min-w-0 border border-default bg-elevated">
          <header class="flex flex-col gap-3 border-b border-default px-4 py-3 sm:px-5 lg:flex-row lg:items-center lg:gap-6">
            <div class="flex min-w-0 flex-col gap-0.5 lg:flex-1">
              <div class="flex flex-wrap items-baseline gap-x-2">
                <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
                  {{ t('arbitrage.tableTitle') }}
                </h2>
                <span class="text-xs text-dimmed">{{ t('arbitrage.rowCount', { count: tableRows.length, total: data?.rows.length ?? 0 }) }}</span>
              </div>
              <span class="text-xs text-muted">{{ t('arbitrage.tableSummary', { count: notableCount, window: windowLabel }) }}</span>
              <span
                v-if="data"
                class="flex items-center gap-1 text-xs text-muted"
              >
                <UIcon
                  name="i-lucide-clock"
                  class="size-3 shrink-0"
                />
                {{ t('arbitrage.latestSummary', { time: latestLabel }) }}
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2.5 lg:shrink-0 lg:flex-col lg:items-end">
              <div class="flex w-full flex-wrap items-center gap-3 sm:w-auto">
                <USelect
                  v-model="settings.view"
                  :items="viewOptions"
                  size="sm"
                  class="w-32"
                  :aria-label="t('arbitrage.view.label')"
                />
                <USelect
                  v-model="settings.sort"
                  :items="sortOptions"
                  size="sm"
                  class="w-48"
                  :aria-label="t('arbitrage.sort.label')"
                />
                <UInput
                  v-model="settings.query"
                  icon="i-lucide-search"
                  :placeholder="t('arbitrage.searchPlaceholder')"
                  size="sm"
                  class="w-full sm:w-56"
                />
              </div>
              <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
                <UTooltip
                  :text="t('arbitrage.plausibleHint')"
                  :ui="{ content: 'h-auto max-w-sm', text: 'whitespace-normal' }"
                >
                  <USwitch
                    v-model="settings.plausibleOnly"
                    size="sm"
                    :label="t('arbitrage.plausibleOnly')"
                  />
                </UTooltip>
                <UTooltip
                  :text="t('arbitrage.plan.showExactHint')"
                  :ui="{ content: 'h-auto max-w-sm', text: 'whitespace-normal' }"
                >
                  <USwitch
                    v-model="settings.showExact"
                    size="sm"
                    :label="t('arbitrage.plan.showExact')"
                  />
                </UTooltip>
              </div>
            </div>
          </header>

          <div
            v-if="implausible.length"
            class="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-default px-4 py-2 text-xs text-muted sm:px-5"
          >
            <UIcon
              :name="settings.plausibleOnly ? 'i-lucide-shield-check' : 'i-lucide-triangle-alert'"
              class="size-3.5 shrink-0"
              :class="settings.plausibleOnly ? 'text-success' : 'text-warning'"
            />
            <span>{{ t(settings.plausibleOnly ? 'arbitrage.implausibleHidden' : 'arbitrage.implausibleShown', { count: implausible.length }) }}</span>
            <UTooltip
              v-for="reason in implausibleReasons"
              :key="reason.issue"
              :text="t(`arbitrage.issues.${reason.issue}Hint`)"
              :ui="{ content: 'h-auto max-w-sm', text: 'whitespace-normal' }"
            >
              <span class="cursor-help rounded-xs border border-default px-1.5 py-0.5 text-[11px] tabular-nums">{{ t(`arbitrage.issues.${reason.issue}`) }} · {{ reason.count }}</span>
            </UTooltip>
            <UButton
              color="neutral"
              variant="link"
              size="xs"
              class="px-0"
              @click="settings.plausibleOnly = !settings.plausibleOnly"
            >
              {{ t(settings.plausibleOnly ? 'arbitrage.implausibleShow' : 'arbitrage.implausibleHide') }}
            </UButton>
          </div>

          <div
            v-if="loading"
            class="px-4 py-10 text-center text-sm text-muted"
          >
            {{ t('common.loading') }}
          </div>
          <div
            v-else-if="arbitrageQueryState.error.value"
            class="px-4 py-10 text-center text-sm text-error"
          >
            {{ t('arbitrage.loadError') }}
          </div>
          <div
            v-else-if="!tableRows.length"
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
                    :class="cellPadding"
                    class="py-2 font-semibold"
                  >
                    {{ t('arbitrage.columns.item') }}
                  </th>
                  <th
                    v-if="shows('cycle')"
                    :class="cellPadding"
                    class="py-2 font-semibold"
                  >
                    {{ t('arbitrage.columns.cycle') }}
                  </th>
                  <th
                    :class="cellPadding"
                    class="py-2 text-right font-semibold"
                  >
                    <UTooltip :text="t('arbitrage.columns.resultHint')">
                      <span class="cursor-help">{{ t('arbitrage.columns.result', { base: baseLabel }) }}</span>
                    </UTooltip>
                  </th>
                  <th
                    v-if="shows('gold')"
                    :class="cellPadding"
                    class="py-2 text-right font-semibold"
                  >
                    <UTooltip :text="t('arbitrage.columns.goldHint', { unit: amount(GOLD_PROFIT_UNIT), base: baseLabel })">
                      <span class="cursor-help">{{ t('arbitrage.columns.gold') }}</span>
                    </UTooltip>
                  </th>
                  <th
                    :class="cellPadding"
                    class="py-2 text-right font-semibold"
                  >
                    <UTooltip :text="t('arbitrage.columns.excessHint')">
                      <span class="cursor-help">{{ t('arbitrage.columns.excess') }}</span>
                    </UTooltip>
                  </th>
                  <th
                    v-if="shows('direct')"
                    :class="cellPadding"
                    class="py-2 text-right font-semibold"
                  >
                    {{ t('arbitrage.columns.direct', { base: baseLabel }) }}
                  </th>
                  <th
                    v-if="shows('indirect')"
                    :class="cellPadding"
                    class="py-2 text-right font-semibold"
                  >
                    {{ t('arbitrage.columns.indirect', { base: baseLabel }) }}
                  </th>
                  <th
                    v-if="shows('deviation')"
                    :class="cellPadding"
                    class="py-2 text-right font-semibold"
                  >
                    <UTooltip :text="t('arbitrage.columns.deviationHint')">
                      <span class="cursor-help">{{ t('arbitrage.columns.deviation') }}</span>
                    </UTooltip>
                  </th>
                  <th
                    v-if="shows('volume')"
                    :class="cellPadding"
                    class="py-2 text-right font-semibold"
                  >
                    <UTooltip :text="t('arbitrage.columns.volumeHint')">
                      <span class="cursor-help">{{ t('arbitrage.columns.volume', { base: baseLabel }) }}</span>
                    </UTooltip>
                  </th>
                  <th
                    v-if="shows('span')"
                    :class="cellPadding"
                    class="py-2 text-right font-semibold"
                  >
                    <UTooltip :text="t('arbitrage.columns.spanHint')">
                      <span class="cursor-help">{{ t('arbitrage.columns.span') }}</span>
                    </UTooltip>
                  </th>
                  <th
                    v-if="shows('history')"
                    :class="cellPadding"
                    class="py-2 font-semibold"
                  >
                    <UTooltip :text="t('arbitrage.columns.historyHint', { limit: settings.streakMin })">
                      <span class="cursor-help">{{ t('arbitrage.columns.history') }}</span>
                    </UTooltip>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-default">
                <template
                  v-for="{ row, loop } in shownRows"
                  :key="rowKey(row)"
                >
                  <tr
                    class="whitespace-nowrap hover:bg-accented/40"
                    :class="shows('cycle') ? '' : 'border-b-0'"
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
                          v-if="linkFor(row)"
                          :to="linkFor(row)"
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
                      v-if="shows('cycle')"
                      :class="cellPadding"
                      class="py-2 text-xs text-muted"
                    >
                      <ArbitrageLoopSteps
                        v-bind="loopView(row, loop)"
                        @toggle="toggleRow(row)"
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
                        v-if="settings.showExact && loop.plan"
                        class="block text-[11px] text-dimmed"
                        :class="compact ? 'whitespace-normal' : ''"
                      >{{ t('arbitrage.plan.exactShort', { value: percent((loop.exactFactor - 1) * 100) }) }}</span>
                    </td>
                    <td
                      v-if="shows('gold')"
                      :class="cellPadding"
                      class="py-2 text-right tabular-nums"
                    >
                      <GoldFee
                        v-if="loop.gold !== null"
                        :trades="goldTrades(row, loop.trades)"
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
                      v-if="shows('direct')"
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
                      v-if="shows('indirect')"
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
                      v-if="shows('deviation')"
                      :class="cellPadding"
                      class="py-2 text-right tabular-nums text-muted"
                    >
                      {{ percent(row.deviation) }}
                    </td>
                    <td
                      v-if="shows('volume')"
                      :class="cellPadding"
                      class="py-2 text-right tabular-nums text-muted"
                    >
                      {{ amount(arbitrageMinVolume(row)) }}
                    </td>
                    <td
                      v-if="shows('span')"
                      :class="cellPadding"
                      class="py-2 text-right tabular-nums text-muted"
                    >
                      {{ row.spanDirect === null ? '–' : `${amount(row.spanDirect)}×` }} / {{ row.spanLeg === null ? '–' : `${amount(row.spanLeg)}×` }}
                    </td>
                    <td
                      v-if="shows('history')"
                      :class="cellPadding"
                      class="py-2"
                    >
                      <div
                        class="flex items-center gap-2"
                        :aria-label="t(row.excess < 0 ? 'arbitrage.historyLabelWorse' : 'arbitrage.historyLabel', { streak: row.streak, windows: row.history.length })"
                      >
                        <ArbitrageHistoryBoxes :cells="historyCells(row)" />
                        <span
                          class="text-xs tabular-nums"
                          :class="signedStreak(row) >= 3 ? 'font-semibold text-highlighted' : 'text-dimmed'"
                        >{{ row.streak ? `${row.streak}×` : '' }}</span>
                      </div>
                    </td>
                  </tr>
                  <tr
                    v-if="!shows('cycle')"
                    class="border-t-0"
                  >
                    <td
                      :colspan="visibleColumns.size"
                      class="pb-2 text-xs text-muted"
                      :class="compact ? 'px-3' : 'px-4'"
                    >
                      <ArbitrageLoopSteps
                        v-bind="loopView(row, loop)"
                        wrap
                        @toggle="toggleRow(row)"
                      />
                    </td>
                  </tr>
                  <tr
                    v-if="expandedRows.has(rowKey(row)) && detailView(row, loop)"
                    :id="detailId(row)"
                    class="border-t-0"
                  >
                    <td
                      :colspan="visibleColumns.size"
                      class="bg-accented/20 py-3"
                      :class="compact ? 'px-3' : 'px-4'"
                    >
                      <ArbitrageStepMarkets
                        v-bind="detailView(row, loop)!"
                        v-model:exact="settings.showExact"
                        @amount="customize(row, { amount: $event })"
                        @step="stepAmount(row, loop, $event)"
                        @rate="(index, value) => setOwnRate(row, index, value)"
                        @reset="customLoops.delete(rowKey(row))"
                      />
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
            <LayoutColumnsDropped
              :columns="droppedColumns"
              :labels="columnLabels"
            />
            <div
              v-if="tableRows.length > visibleRows.length"
              class="border-t border-default px-4 py-3 text-center"
            >
              <UButton
                color="neutral"
                variant="ghost"
                size="sm"
                @click="limit += ARBITRAGE_PAGE_SIZE"
              >
                {{ t('arbitrage.showMore', { count: tableRows.length - visibleRows.length }) }}
              </UButton>
            </div>
          </div>
        </section>

        <p class="layout-hint max-w-4xl text-xs leading-5 text-muted">
          {{ t('arbitrage.converted') }}
          <NuxtLink
            :to="`${DATA_INFO_NAV_LINK.to}#converted`"
            class="underline underline-offset-4 hover:text-highlighted"
          >{{ t('conversion.more') }}</NuxtLink>
        </p>

        <details class="layout-hint text-xs leading-5 text-dimmed">
          <summary class="cursor-pointer text-muted">
            {{ t('arbitrage.methodTitle') }}
          </summary>
          <p class="mt-2">
            {{ t('arbitrage.method') }}
          </p>
        </details>
      </template>
    </UContainer>
  </div>
</template>
