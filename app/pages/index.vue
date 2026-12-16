<script setup lang="ts">
import type { ExchangeType } from '~~/shared/types/poe'
import { DEFAULT_CURRENCY_IDS, DEFAULT_TARGET_ID, EXCHANGE_TYPES, EXTREME_VALUE_IDS } from '~~/shared/types/constants'
import { buildSeriesWithTargetSparkline, formatRate, resolveLines, toTarget, type ResolvedLine } from '~/utils/rates'
import { useExchange, useHistory, useLeagues } from '~/composables/usePoeApi'
import { useDashboardSettings, type RangeMode } from '~/composables/useDashboardSettings'

const {
  league,
  type,
  targetId,
  selectedIds,
  range,
  logScale,
  showExtreme,
  settingsLoaded
} = useDashboardSettings()

const leaguesQuery = useLeagues()
const exchangeQuery = useExchange(league, type)

// Pick a sensible default league once loaded (prefer "Standard", else first).
// Wait for localStorage restore on client so we don't override a saved league.
watchEffect(() => {
  if (league.value) return
  if (import.meta.client && !settingsLoaded.value) return
  const leagues = leaguesQuery.data.value
  if (!leagues?.length) return
  const preferred = leagues.find(l => l.name.toLowerCase() === 'standard')
    ?? leagues.find(l => l.name.toLowerCase().includes('standard'))
    ?? leagues[0]
  league.value = preferred?.name ?? ''
})

const exchangeData = computed(() => exchangeQuery.data.value)
const lines = computed<ResolvedLine[]>(() => exchangeData.value ? resolveLines(exchangeData.value) : [])

const lineById = computed(() => {
  const map = new Map<string, ResolvedLine>()
  for (const l of lines.value) map.set(l.id, l)
  return map
})

const targetLine = computed(() => lineById.value.get(targetId.value))

// When data/type changes, make sure target exists; fallback to divine -> first.
watchEffect(() => {
  const list = lines.value
  if (!list.length) return
  if (lineById.value.has(targetId.value)) return
  const fallback = list.find(l => l.id === DEFAULT_TARGET_ID) ?? list.find(l => l.id === 'exalted') ?? list[0]
  if (fallback) targetId.value = fallback.id
})

// Prune selected ids that don't exist in current type (but keep them if user switches back later? no, keep simple).
const availableIdSet = computed(() => new Set(lines.value.map(l => l.id)))
const selectedExistingIds = computed(() => selectedIds.value.filter(id => availableIdSet.value.has(id)))

const currencyOptions = computed(() =>
  lines.value.map(l => ({
    label: l.name,
    value: l.id,
    icon: undefined as string | undefined,
    avatar: l.image ? { src: l.image, alt: l.name } : undefined,
    description: l.category
  }))
)

const targetOptions = computed(() =>
  lines.value
    .filter(l => showExtreme.value || !EXTREME_VALUE_IDS.has(l.id))
    .map(l => ({ label: l.name, value: l.id, avatar: l.image ? { src: l.image, alt: l.name } : undefined }))
)

const leagueOptions = computed(() =>
  (leaguesQuery.data.value ?? []).map(l => ({ label: l.name, value: l.name }))
)

const typeOptions = EXCHANGE_TYPES.map(t => ({ label: formatTypeLabel(t), value: t }))

const rangeOptions = computed(() => {
  const opts: Array<{ label: string, value: RangeMode, disabled?: boolean, description?: string }> = [
    { label: '7 days (API sparkline)', value: '7d' }
  ]
  const snapCount = historyQuery.data.value?.snapshotCount ?? 0
  const hasHistory = snapCount >= 2
  opts.push({ label: `30 days (${hasHistory ? 'snapshots' : 'no snapshots yet'})`, value: '30d', disabled: !hasHistory })
  opts.push({ label: `90 days (${hasHistory ? 'snapshots' : 'no snapshots yet'})`, value: '90d', disabled: !hasHistory })
  opts.push({ label: `All collected (${snapCount} pts)`, value: 'all', disabled: !hasHistory })
  return opts
})

const wantsHistory = computed(() => range.value !== '7d')

const historyIds = computed(() => {
  const ids = new Set<string>(selectedExistingIds.value)
  if (targetId.value) ids.add(targetId.value)
  return Array.from(ids)
})

const historyQuery = useHistory({
  league,
  type,
  target: targetId,
  ids: historyIds,
  enabled: computed(() => wantsHistory.value || true) // always fetch lightly to know availability
})

const displaySeries = computed(() => {
  const t = targetLine.value
  if (!t) return []
  const hist = historyQuery.data.value?.points ?? {}
  const out = []
  for (const id of selectedExistingIds.value) {
    const line = lineById.value.get(id)
    if (!line) continue
    if (!showExtreme.value && EXTREME_VALUE_IDS.has(id) && id !== targetId.value) continue
    const points = filterHistory(hist[id] ?? [], range.value)
    // Use both coin+target sparkline percent series to reconstruct absolute
    // values per point, then compute the cross-rate (sparkline is % change, not price).
    const series = buildSeriesWithTargetSparkline(line, t, points)
    if (series) out.push(series)
  }
  // Keep target out of chart unless explicitly selected (it would be a flat 1.0 line).
  return out
})

function filterHistory(points: Array<{ t: number, v: number }>, mode: RangeMode) {
  if (mode === '7d' || !points.length) return []
  if (mode === 'all') return points
  const days = mode === '30d' ? 30 : 90
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000
  return points.filter(p => p.t >= cutoff)
}

const targetName = computed(() => targetLine.value?.name ?? targetId.value ?? 'target')

const lastUpdated = computed(() => {
  const ts = exchangeData.value?.fetchedAt
  if (!ts) return null
  return new Date(ts).toLocaleString()
})

const isEmptyPayload = computed(() => {
  const d = exchangeData.value
  if (!d) return false
  return (d.lines?.length ?? 0) === 0
})

const rateLimitHint = computed(() => {
  const err = exchangeQuery.error.value as { statusCode?: number, statusMessage?: string, message?: string } | null
  if (!err) return null
  const status = err.statusCode
  if (status === 429) return 'Rate limit reached (poe.ninja allows ~12 requests / 5 min). The server backs off automatically — please wait a moment and retry.'
  return err.statusMessage || err.message || 'Failed to load data.'
})

const showRateLimitBanner = computed(() => {
  const err = exchangeQuery.error.value as { statusCode?: number } | null
  return err?.statusCode === 429
})

function formatTypeLabel(t: ExchangeType): string {
  return t.replace(/([a-z])([A-Z])/g, '$1 $2')
}

function selectDefaults() {
  const available = new Set(lines.value.map(l => l.id))
  const defaults = DEFAULT_CURRENCY_IDS.filter(id => available.has(id))
  selectedIds.value = defaults.length ? defaults : lines.value.slice(0, 6).map(l => l.id)
}

function clearSelection() {
  selectedIds.value = []
}

function onRangeChange(value: RangeMode) {
  range.value = value
}

const stats = computed(() => {
  const t = targetLine.value
  if (!t) return []
  const selected = displaySeries.value
  const divine = lineById.value.get('divine')
  const exalted = lineById.value.get('exalted')
  const chaos = lineById.value.get('chaos')
  const items: Array<{ label: string, value: string, hint?: string, image?: string }> = []

  if (divine) {
    const v = toTarget(divine.primaryValue, t.primaryValue)
    items.push({ label: 'Divine Orb', value: v ? `${formatRate(v)} ${t.name}` : '—', image: divine.image })
  }
  if (exalted) {
    const v = toTarget(exalted.primaryValue, t.primaryValue)
    items.push({ label: 'Exalted Orb', value: v ? `${formatRate(v)} ${t.name}` : '—', image: exalted.image })
  }
  if (chaos) {
    const v = toTarget(chaos.primaryValue, t.primaryValue)
    items.push({ label: 'Chaos Orb', value: v ? `${formatRate(v)} ${t.name}` : '—', image: chaos.image })
  }
  items.push({ label: 'Selected', value: String(selected.length), hint: `of ${lines.value.length} in ${formatTypeLabel(type.value)}` })
  return items
})

const extremeSelected = computed(() => selectedExistingIds.value.filter(id => EXTREME_VALUE_IDS.has(id)))
</script>

<template>
  <UContainer class="py-6 sm:py-8 space-y-6">
    <div class="space-y-1">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="text-2xl sm:text-3xl font-semibold tracking-tight text-highlighted">
          Currency market
        </h1>
        <UBadge
          color="primary"
          variant="subtle"
          size="sm"
        >
          PoE2
        </UBadge>
      </div>
      <p class="text-sm text-muted max-w-2xl">
        Live exchange rates from poe.ninja, proxied through this server and cached to respect the API rate limit.
      </p>
    </div>

    <UAlert
      v-if="showRateLimitBanner"
      color="warning"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      title="Rate limit reached"
      :description="rateLimitHint ?? undefined"
    />

    <UAlert
      v-else-if="exchangeQuery.isError.value && rateLimitHint"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      title="Could not load exchange data"
      :description="rateLimitHint"
    />

    <UAlert
      v-if="isEmptyPayload && !exchangeQuery.isLoading.value"
      color="info"
      variant="subtle"
      icon="i-lucide-info"
      title="No data for this league / category"
      description="poe.ninja returned an empty result for this selection. This often happens for inactive leagues (e.g. “Standard” in some PoE2 seasons). Try a different league or category."
    />

    <UCard :ui="{ body: 'space-y-4' }">
      <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted">League</label>
          <USelectMenu
            v-model="league"
            :items="leagueOptions"
            value-key="value"
            label-key="label"
            :loading="leaguesQuery.isLoading.value"
            placeholder="Select league"
            searchable
            class="w-full"
          />
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted">Category (type)</label>
          <USelectMenu
            v-model="type"
            :items="typeOptions"
            value-key="value"
            label-key="label"
            class="w-full"
          />
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted">Target currency (value shown in)</label>
          <USelectMenu
            v-model="targetId"
            :items="targetOptions"
            value-key="value"
            label-key="label"
            :loading="exchangeQuery.isLoading.value"
            placeholder="Select target currency"
            searchable
            class="w-full"
          />
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted">Time range</label>
          <USelect
            :model-value="range"
            :items="rangeOptions"
            value-key="value"
            label-key="label"
            class="w-full"
            @update:model-value="(v) => onRangeChange(v as RangeMode)"
          />
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
        <span class="inline-flex items-center gap-1.5">
          <UIcon
            name="i-lucide-database"
            class="size-3.5"
          />
          <span>Source: poe.ninja exchange API</span>
        </span>
        <span class="inline-flex items-center gap-1.5">
          <UIcon
            name="i-lucide-clock"
            class="size-3.5"
          />
          <span>Last fetch: {{ lastUpdated ?? '—' }}</span>
        </span>
        <span class="inline-flex items-center gap-1.5">
          <UIcon
            name="i-lucide-hard-drive"
            class="size-3.5"
          />
          <span>Snapshots stored: {{ historyQuery.data.value?.snapshotCount ?? 0 }}</span>
        </span>
        <span
          v-if="exchangeQuery.isFetching.value"
          class="inline-flex items-center gap-1.5 text-primary"
        >
          <UIcon
            name="i-lucide-loader-circle"
            class="size-3.5 animate-spin"
          />
          refreshing
        </span>
      </div>
    </UCard>

    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <UCard
        v-for="stat in stats"
        :key="stat.label"
        :ui="{ body: 'p-4 sm:p-4' }"
      >
        <div class="flex items-center gap-2">
          <img
            v-if="stat.image"
            :src="stat.image"
            :alt="stat.label"
            class="size-5 rounded object-contain bg-elevated/50 ring-1 ring-default"
            loading="lazy"
          >
          <p class="text-xs text-muted">
            {{ stat.label }}
          </p>
        </div>
        <p class="mt-1 text-lg font-semibold text-highlighted tabular-nums">
          {{ stat.value }}
        </p>
        <p
          v-if="stat.hint"
          class="text-[11px] text-dimmed mt-0.5"
        >
          {{ stat.hint }}
        </p>
      </UCard>
    </div>

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <UCard :ui="{ body: 'space-y-4' }">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 class="text-base font-semibold text-highlighted">
              Price history
            </h2>
            <p class="text-xs text-muted mt-0.5">
              <span v-if="range === '7d'">7-day sparkline from the poe.ninja API (real API data).</span>
              <span v-else>Collected local snapshots (real data gathered by this app over time). New points are added by the hourly snapshot task.</span>
            </p>
          </div>
          <div class="flex items-center gap-3">
            <label class="inline-flex items-center gap-2 text-xs text-muted cursor-pointer">
              <USwitch
                v-model="logScale"
                size="sm"
              />
              Log scale
            </label>
          </div>
        </div>

        <UAlert
          v-if="extremeSelected.length && !logScale"
          color="neutral"
          variant="subtle"
          icon="i-lucide-info"
          :description="`“${extremeSelected.map(id => lineById.get(id)?.name ?? id).join(', ')}” can dwarf other lines. Enable log scale or hide extreme values for readability.`"
        />

        <DashboardCurrencyChart
          :series="displaySeries"
          :mode="range === '7d' ? '7d' : 'history'"
          :target-name="targetName"
          :log-scale="logScale"
          :loading="exchangeQuery.isLoading.value || (wantsHistory && historyQuery.isLoading.value)"
        />

        <p class="text-[11px] text-dimmed">
          Cross-rate: <span class="font-mono">price(coin, target) = primaryValue(coin) / primaryValue(target)</span>. Both values come from the same poe.ninja overview (same reference unit), so the unit cancels out.
        </p>
      </UCard>

      <UCard :ui="{ body: 'space-y-4' }">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 class="text-base font-semibold text-highlighted">
              Currencies
            </h2>
            <p class="text-xs text-muted mt-0.5">
              Pick typical currencies or add any from the current category.
            </p>
          </div>
          <div class="flex items-center gap-1">
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              @click="selectDefaults"
            >
              Defaults
            </UButton>
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              @click="clearSelection"
            >
              Clear
            </UButton>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted">Selected currencies</label>
          <USelectMenu
            v-model="selectedIds"
            :items="currencyOptions"
            value-key="value"
            label-key="label"
            multiple
            searchable
            :loading="exchangeQuery.isLoading.value"
            placeholder="Add currencies to compare…"
            class="w-full"
          />
        </div>

        <div class="flex flex-wrap gap-2">
          <UButton
            v-for="id in DEFAULT_CURRENCY_IDS"
            :key="id"
            size="xs"
            :color="selectedIds.includes(id) ? 'primary' : 'neutral'"
            :variant="selectedIds.includes(id) ? 'soft' : 'outline'"
            :disabled="!availableIdSet.has(id)"
            @click="selectedIds = selectedIds.includes(id) ? selectedIds.filter(x => x !== id) : [...selectedIds, id]"
          >
            <span class="inline-flex items-center gap-1.5">
              <img
                v-if="lineById.get(id)?.image"
                :src="lineById.get(id)?.image"
                :alt="lineById.get(id)?.name ?? id"
                class="size-4 rounded object-contain"
                loading="lazy"
              >
              <span>{{ lineById.get(id)?.name ?? id }}</span>
            </span>
          </UButton>
        </div>

        <USeparator />

        <div class="space-y-2">
          <label class="inline-flex items-center gap-2 text-xs text-muted cursor-pointer">
            <USwitch
              v-model="showExtreme"
              size="sm"
            />
            Show extreme-value currencies (e.g. Mirror)
          </label>
          <p class="text-[11px] text-dimmed">
            Mirror of Kalandra and similar items can be orders of magnitude above other currencies and flatten the chart. Use log scale or hide them.
          </p>
        </div>

        <USeparator />

        <div class="space-y-2">
          <p class="text-xs font-medium text-muted">
            Category notes
          </p>
          <ul class="text-[11px] text-dimmed space-y-1 list-disc pl-4">
            <li><span class="text-muted">Currency</span>: Divine/Exalted/Chaos/Orbs (most common reference pair in PoE2).</li>
            <li><span class="text-muted">Fragments, Runes, SoulCores, Essences, UncutGems…</span> are separate poe.ninja types and require a separate request.</li>
            <li>Switching category loads that category's list (one cached server request).</li>
          </ul>
        </div>
      </UCard>
    </div>

    <DashboardCurrencyTable
      :series="displaySeries"
      :target-name="targetName"
      :loading="exchangeQuery.isLoading.value"
    />
  </UContainer>
</template>
