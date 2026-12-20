<script setup lang="ts">
import type { GggArbitrageRoute, GggArbitrageWindow } from '~~/shared/types/poe'
import { GGG_EXCHANGE_SOURCE_NAME } from '~~/shared/types/constants'
import { useGggArbitrage, useLeagues } from '~/composables/usePoeApi'
import { ARBITRAGE_MAX_SPANS, ARBITRAGE_MIN_VOLUMES, ARBITRAGE_PAGE_SIZE, arbitrageMinVolume, filterArbitrageRows, isArbitrageSort, medianOf, routeMedians, sortArbitrageRows, withRouteExcess } from '~/utils/arbitrage'
import type { ArbitrageRow, ArbitrageSort } from '~/utils/arbitrage'
import { formatChange, formatCompact, formatRateDisplay } from '~/utils/rates'
import { currencyDetailLink } from '~/utils/routes'
import { compareText } from '~/utils/sort'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const { league, settingsLoaded } = useDashboardSettings()
const { gggExchangeEnabled, loaded: featuresLoaded } = useAppFeatures()
const { demoBuild } = useDemoMode()
const leaguesQuery = useLeagues()

const WINDOWS: GggArbitrageWindow[] = [1, 6, 24]
const windowHours = ref<GggArbitrageWindow>(6)
const via = ref<GggArbitrageRoute | 'all'>('all')
const sort = ref<ArbitrageSort>('excess')
const minVolumeEx = ref<number>(500)
const maxSpan = ref<number>(0)
const minPriceEx = ref<number>(1)
const search = ref('')
const limit = ref(ARBITRAGE_PAGE_SIZE)
const queryApplied = ref(false)

function queryString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined
}

watch(settingsLoaded, (loaded) => {
  if (!loaded || queryApplied.value) return
  const query = route.query
  const queryLeague = queryString(query.league)
  if (queryLeague) league.value = queryLeague
  const window = Number(queryString(query.window))
  if ((WINDOWS as number[]).includes(window)) windowHours.value = window as GggArbitrageWindow
  const queryVia = queryString(query.via)
  if (queryVia === 'divine' || queryVia === 'chaos') via.value = queryVia
  const querySort = queryString(query.sort)
  if (isArbitrageSort(querySort)) sort.value = querySort
  const volume = Number(queryString(query.minVol))
  if (ARBITRAGE_MIN_VOLUMES.includes(volume)) minVolumeEx.value = volume
  const span = Number(queryString(query.maxSpan))
  if (ARBITRAGE_MAX_SPANS.includes(span)) maxSpan.value = span
  search.value = queryString(query.q) ?? ''
  queryApplied.value = true
}, { immediate: true })

watch([leaguesQuery.data, queryApplied], () => {
  const leagues = leaguesQuery.data.value
  if (!queryApplied.value || !leagues?.length) return
  if (league.value && leagues.some(l => l.name === league.value)) return
  const current = leagues.filter(l => l.isCurrent)
  league.value = (current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0] ?? leagues[0])?.name ?? ''
}, { immediate: true })

watch([queryApplied, league, windowHours, via, sort, minVolumeEx, maxSpan, search], () => {
  if (!queryApplied.value) return
  router.replace({
    query: {
      ...(league.value ? { league: league.value } : {}),
      ...(windowHours.value !== 6 ? { window: String(windowHours.value) } : {}),
      ...(via.value !== 'all' ? { via: via.value } : {}),
      ...(sort.value !== 'excess' ? { sort: sort.value } : {}),
      ...(minVolumeEx.value !== 500 ? { minVol: String(minVolumeEx.value) } : {}),
      ...(maxSpan.value ? { maxSpan: String(maxSpan.value) } : {}),
      ...(search.value.trim() ? { q: search.value.trim() } : {})
    }
  })
})

watch([league, windowHours, via, sort, minVolumeEx, maxSpan, search], () => {
  limit.value = ARBITRAGE_PAGE_SIZE
})

const enabled = computed(() => queryApplied.value && gggExchangeEnabled.value && !demoBuild)
const arbitrageQuery = useGggArbitrage(league, windowHours, enabled)
const data = computed(() => arbitrageQuery.currentData.value)
const loading = computed(() => !data.value && !arbitrageQuery.error.value)

const qualityRows = computed(() => filterArbitrageRows(data.value?.rows ?? [], {
  query: '',
  route: via.value,
  minVolumeEx: minVolumeEx.value,
  minPriceEx: minPriceEx.value,
  maxSpan: maxSpan.value
}))
const filteredMedians = computed(() => routeMedians(qualityRows.value))
const filteredMedian = computed(() => medianOf(qualityRows.value.map(row => row.deviation)))
const filteredRows = computed(() => sortArbitrageRows(
  filterArbitrageRows(withRouteExcess(qualityRows.value), { query: search.value, route: 'all', minVolumeEx: 0, minPriceEx: 0, maxSpan: 0 }),
  sort.value
))
const visibleRows = computed(() => filteredRows.value.slice(0, limit.value))
const filteredNegativeShare = computed(() => {
  const quality = qualityRows.value
  return quality.length ? quality.filter(row => row.deviation < 0).length / quality.length : null
})

const leagueOptions = computed(() => (leaguesQuery.data.value ?? [])
  .map(l => ({ label: l.isCurrent ? t('common.currentLeague', { name: l.name }) : l.name, value: l.name }))
  .sort((a, b) => compareText(a.value, b.value)))
const windowOptions = computed(() => WINDOWS.map(value => ({ label: t('arbitrage.windowOption', { hours: value }), value })))
const viaOptions = computed(() => [
  { label: t('arbitrage.viaAll'), value: 'all' },
  { label: t('arbitrage.viaDivine'), value: 'divine' },
  { label: t('arbitrage.viaChaos'), value: 'chaos' }
])
const sortOptions = computed(() => [
  { label: t('arbitrage.sortExcess'), value: 'excess' },
  { label: t('arbitrage.sortDeviation'), value: 'deviation' },
  { label: t('arbitrage.sortVolume'), value: 'volume' },
  { label: t('arbitrage.sortStreak'), value: 'streak' }
])
const volumeOptions = computed(() => ARBITRAGE_MIN_VOLUMES.map(value => ({
  label: value ? t('arbitrage.minVolumeOption', { value: formatCompact(value) }) : t('arbitrage.off'),
  value
})))
const spanOptions = computed(() => ARBITRAGE_MAX_SPANS.map(value => ({
  label: value ? t('arbitrage.maxSpanOption', { value: value.toLocaleString(locale.value) }) : t('arbitrage.off'),
  value
})))

const darkScope = 'dark'
const fieldLabel = 'mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase'

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString(locale.value, { dateStyle: 'short', timeStyle: 'short' })
}

function formatPercent(value: number | null | undefined): string {
  return value === null || value === undefined ? '–' : formatChange(value)
}

function formatSpan(value: number | null): string {
  return value === null ? '–' : `${value.toLocaleString(locale.value, { maximumFractionDigits: 2 })}×`
}

function deviationClass(value: number): string {
  if (Math.abs(value) < 5) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}

function linkFor(row: ArbitrageRow) {
  return row.id && row.type ? currencyDetailLink(row.id, { league: league.value, type: row.type }) : undefined
}

function routeLabel(value: GggArbitrageRoute): string {
  return value === 'divine' ? t('arbitrage.viaDivineShort') : t('arbitrage.viaChaosShort')
}

const statusText = computed(() => {
  if (featuresLoaded.value && (!gggExchangeEnabled.value || demoBuild)) return t('arbitrage.statusDisabled')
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
      <UContainer class="flex flex-col gap-5 py-6">
        <div class="max-w-3xl space-y-1.5">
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
          <p class="layout-hint text-sm leading-6 text-muted">
            {{ t('arbitrage.subtitle', { source: GGG_EXCHANGE_SOURCE_NAME }) }}
          </p>
        </div>
        <div class="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,16rem)_minmax(0,10rem)_minmax(0,12rem)_minmax(0,12rem)_minmax(0,12rem)] lg:items-end">
          <div>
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
          <div>
            <label :class="fieldLabel">{{ t('arbitrage.window') }}</label>
            <USelect
              v-model="windowHours"
              :items="windowOptions"
              class="w-full"
            />
          </div>
          <div>
            <label :class="fieldLabel">{{ t('arbitrage.via') }}</label>
            <USelect
              v-model="via"
              :items="viaOptions"
              class="w-full"
            />
          </div>
          <div>
            <label :class="fieldLabel">{{ t('arbitrage.minVolume') }}</label>
            <USelect
              v-model="minVolumeEx"
              :items="volumeOptions"
              class="w-full"
            />
          </div>
          <div>
            <label :class="fieldLabel">{{ t('arbitrage.maxSpan') }}</label>
            <USelect
              v-model="maxSpan"
              :items="spanOptions"
              class="w-full"
            />
          </div>
        </div>
      </UContainer>
    </section>

    <UContainer class="space-y-6 py-6 lg:py-8">
      <UAlert
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :title="t('arbitrage.warningTitle')"
        :description="t('arbitrage.warning')"
      />

      <p
        v-if="statusText"
        class="border border-default bg-elevated px-4 py-6 text-center text-sm text-muted"
      >
        {{ statusText }}
      </p>

      <template v-else>
        <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div class="border border-default bg-elevated px-4 py-3">
            <p class="text-xs text-muted">
              {{ t('arbitrage.referenceTitle') }}
            </p>
            <p class="mt-1 text-xl font-semibold tabular-nums text-highlighted">
              {{ formatPercent(data?.reference?.deviation) }}
            </p>
            <p
              v-if="data?.reference"
              class="mt-1 text-xs text-dimmed tabular-nums"
            >
              {{ t('arbitrage.referenceDetail', { direct: formatRateDisplay(data.reference.direct), viaChaos: formatRateDisplay(data.reference.viaChaos) }) }}
            </p>
          </div>
          <div class="border border-default bg-elevated px-4 py-3">
            <p class="text-xs text-muted">
              {{ t('arbitrage.medianTitle') }}
            </p>
            <p class="mt-1 text-xl font-semibold tabular-nums text-highlighted">
              {{ formatPercent(filteredMedian) }}
            </p>
            <p
              v-if="data?.summary"
              class="mt-1 text-xs text-dimmed tabular-nums"
            >
              {{ t('arbitrage.medianDetail', { divine: formatPercent(filteredMedians.divine), chaos: formatPercent(filteredMedians.chaos), all: formatPercent(data.summary.medianDeviation) }) }}
            </p>
          </div>
          <div class="border border-default bg-elevated px-4 py-3">
            <p class="text-xs text-muted">
              {{ t('arbitrage.negativeTitle') }}
            </p>
            <p class="mt-1 text-xl font-semibold tabular-nums text-highlighted">
              {{ data?.summary ? `${Math.round(data.summary.negativeShare * 100)} %` : '–' }}
            </p>
            <p
              v-if="filteredNegativeShare !== null"
              class="mt-1 text-xs text-dimmed tabular-nums"
            >
              {{ t('arbitrage.negativeDetail', { share: Math.round(filteredNegativeShare * 100) }) }}
            </p>
          </div>
          <div class="border border-default bg-elevated px-4 py-3">
            <p class="text-xs text-muted">
              {{ t('arbitrage.windowTitle') }}
            </p>
            <p class="mt-1 text-xl font-semibold tabular-nums text-highlighted">
              {{ data?.windowStart && data.latestHour !== null ? `${formatTime(data.windowStart)}` : '–' }}
            </p>
            <p
              v-if="data?.summary"
              class="mt-1 text-xs text-dimmed tabular-nums"
            >
              {{ t('arbitrage.windowDetail', { hours: data.windowHours, count: data.summary.count, windows: data.windows }) }}
            </p>
          </div>
        </div>

        <section class="min-w-0 border border-default bg-elevated">
          <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-default px-4 py-3 sm:px-5">
            <div class="flex min-w-0 flex-col gap-0.5">
              <div class="flex flex-wrap items-baseline gap-x-2">
                <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
                  {{ t('arbitrage.tableTitle') }}
                </h2>
                <span class="text-xs text-dimmed">{{ t('arbitrage.rowCount', { count: filteredRows.length, total: data?.rows.length ?? 0 }) }}</span>
              </div>
              <span class="layout-hint text-xs text-muted">{{ t('arbitrage.tableHint') }}</span>
            </div>
            <div class="flex w-full flex-wrap items-center gap-3 sm:ml-auto sm:w-auto">
              <USelect
                v-model="sort"
                :items="sortOptions"
                size="sm"
                class="w-48"
              />
              <UInput
                v-model="search"
                icon="i-lucide-search"
                :placeholder="t('arbitrage.searchPlaceholder')"
                size="sm"
                class="w-full sm:w-56"
              />
            </div>
          </header>

          <div
            v-if="loading"
            class="px-4 py-10 text-center text-sm text-muted"
          >
            {{ t('common.loading') }}
          </div>
          <div
            v-else-if="arbitrageQuery.error.value"
            class="px-4 py-10 text-center text-sm text-error"
          >
            {{ t('arbitrage.loadError') }}
          </div>
          <div
            v-else-if="!filteredRows.length"
            class="px-4 py-10 text-center text-sm text-muted"
          >
            {{ t('arbitrage.noRows') }}
          </div>
          <div
            v-else
            class="overflow-x-auto"
          >
            <table class="w-full min-w-[56rem] text-sm">
              <thead class="border-b border-default text-left font-condensed text-[11px] tracking-[0.12em] text-muted uppercase">
                <tr>
                  <th class="px-4 py-2 font-semibold">
                    {{ t('arbitrage.columns.item') }}
                  </th>
                  <th class="px-3 py-2 font-semibold">
                    {{ t('arbitrage.columns.via') }}
                  </th>
                  <th class="px-3 py-2 text-right font-semibold">
                    {{ t('arbitrage.columns.direct') }}
                  </th>
                  <th class="px-3 py-2 text-right font-semibold">
                    {{ t('arbitrage.columns.indirect') }}
                  </th>
                  <th class="px-3 py-2 text-right font-semibold">
                    <UTooltip :text="t('arbitrage.columns.deviationHint')">
                      <span class="cursor-help">{{ t('arbitrage.columns.deviation') }}</span>
                    </UTooltip>
                  </th>
                  <th class="px-3 py-2 text-right font-semibold">
                    <UTooltip :text="t('arbitrage.columns.excessHint')">
                      <span class="cursor-help">{{ t('arbitrage.columns.excess') }}</span>
                    </UTooltip>
                  </th>
                  <th class="px-3 py-2 text-right font-semibold">
                    <UTooltip :text="t('arbitrage.columns.volumeHint')">
                      <span class="cursor-help">{{ t('arbitrage.columns.volume') }}</span>
                    </UTooltip>
                  </th>
                  <th class="px-3 py-2 text-right font-semibold">
                    <UTooltip :text="t('arbitrage.columns.spanHint')">
                      <span class="cursor-help">{{ t('arbitrage.columns.span') }}</span>
                    </UTooltip>
                  </th>
                  <th class="px-4 py-2 text-right font-semibold">
                    <UTooltip :text="t('arbitrage.columns.streakHint', { windows: data?.windows ?? 0 })">
                      <span class="cursor-help">{{ t('arbitrage.columns.streak') }}</span>
                    </UTooltip>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-default">
                <tr
                  v-for="row in visibleRows"
                  :key="`${row.metadataId}|${row.via}`"
                  class="hover:bg-accented/40"
                >
                  <td class="px-4 py-2">
                    <div class="flex min-w-0 items-center gap-2">
                      <img
                        v-if="row.image"
                        :src="row.image"
                        :alt="row.name"
                        class="size-6 shrink-0 object-contain"
                        loading="lazy"
                      >
                      <NuxtLink
                        v-if="linkFor(row)"
                        :to="linkFor(row)"
                        class="truncate text-highlighted hover:underline"
                      >
                        {{ row.name }}
                      </NuxtLink>
                      <span
                        v-else
                        class="truncate text-highlighted"
                      >{{ row.name }}</span>
                    </div>
                  </td>
                  <td class="px-3 py-2 text-muted">
                    {{ routeLabel(row.via) }}
                  </td>
                  <td class="px-3 py-2 text-right tabular-nums">
                    {{ formatRateDisplay(row.direct) }}
                  </td>
                  <td class="px-3 py-2 text-right tabular-nums text-muted">
                    {{ formatRateDisplay(row.indirect) }}
                  </td>
                  <td
                    class="px-3 py-2 text-right tabular-nums"
                    :class="deviationClass(row.deviation)"
                  >
                    {{ formatPercent(row.deviation) }}
                  </td>
                  <td
                    class="px-3 py-2 text-right font-medium tabular-nums"
                    :class="deviationClass(row.excess)"
                  >
                    {{ formatPercent(row.excess) }}
                  </td>
                  <td class="px-3 py-2 text-right tabular-nums text-muted">
                    {{ formatCompact(arbitrageMinVolume(row)) }}
                  </td>
                  <td class="px-3 py-2 text-right tabular-nums text-muted">
                    {{ formatSpan(row.spanDirect) }} / {{ formatSpan(row.spanLeg) }}
                  </td>
                  <td class="px-4 py-2 text-right tabular-nums">
                    {{ row.streak ? `${row.streak} / ${data?.windows ?? 0}` : '–' }}
                  </td>
                </tr>
              </tbody>
            </table>
            <div
              v-if="filteredRows.length > visibleRows.length"
              class="border-t border-default px-4 py-3 text-center"
            >
              <UButton
                color="neutral"
                variant="ghost"
                size="sm"
                @click="limit += ARBITRAGE_PAGE_SIZE"
              >
                {{ t('arbitrage.showMore', { count: filteredRows.length - visibleRows.length }) }}
              </UButton>
            </div>
          </div>
        </section>

        <p class="layout-hint text-xs leading-5 text-dimmed">
          {{ t('arbitrage.method') }}
        </p>
      </template>
    </UContainer>
  </div>
</template>
