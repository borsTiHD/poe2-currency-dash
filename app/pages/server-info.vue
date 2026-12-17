<script setup lang="ts">
import type { AppConfigResponse, SchedulerRetryQueueItem, SchedulerRunDiagnostic, SchedulerRunStatus, SchedulerTimelineEntry, SchedulerTimelineItem, ServerInfoResponse, TrackedItemProfile } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, formatSnapshotIntervalLabel } from '~~/shared/types/constants'
import { currencyDetailLink } from '~/utils/routes'

definePageMeta({
  middleware: async () => {
    const config = await useRequestFetch()<AppConfigResponse>('/api/config').catch(() => null)
    if (config && !config.serverInfoEnabled) {
      return abortNavigation(createError({ statusCode: 404, statusMessage: 'Page Not Found' }))
    }
  }
})

const { t, locale } = useI18n()
const toast = useToast()
const { data: info, pending, error } = useFetch<ServerInfoResponse>('/api/server-info', {
  key: 'server-info'
})

const snapshotInterval = computed(() =>
  formatSnapshotIntervalLabel(info.value?.snapshots.intervalMinutes ?? 60)
)
const databaseLabel = computed(() => {
  const dialect = info.value?.database
  if (dialect === 'postgres') return t('serverInfo.databasePostgres')
  if (dialect === 'sqlite') return t('serverInfo.databaseSqlite')
  return t('serverInfo.databaseUnknown')
})
const trackedInterval = computed(() =>
  formatSnapshotIntervalLabel(info.value?.trackedItems.intervalMinutes ?? 120)
)
const snapshotTypes = computed(() =>
  (info.value?.snapshots.types ?? []).map(type => t(`categories.${type}`)).join(', ')
)
const snapshotLeagues = computed(() => {
  const leagues = info.value?.snapshots.leagues ?? []
  return leagues.length ? leagues.join(', ') : t('serverInfo.autoLeague')
})

function trackedProfileLabel(profile: TrackedItemProfile): string {
  return profile.label?.trim()
    || (profile.name && profile.baseType ? `${profile.name} (${profile.baseType})` : profile.name ?? profile.baseType ?? profile.id)
}

function trackedProfileRarity(profile: TrackedItemProfile): string {
  const rarity = profile.rarity ?? (profile.name ? 'unique' : 'normal')
  return t(`tradeSearch.rarities.${rarity}`)
}

function trackedItemLink(profile: TrackedItemProfile) {
  return currencyDetailLink(profile.id, { type: 'TrackedItems' })
}

const diagnostics = computed(() => info.value?.diagnostics)
const diagnosticCards = computed(() => [
  {
    key: 'exchange' as const,
    title: t('serverInfo.diagnostics.exchangeTitle'),
    run: diagnostics.value?.exchange ?? null,
    nextRunAt: info.value?.nextRuns.exchange ?? null
  },
  {
    key: 'trade' as const,
    title: t('serverInfo.diagnostics.tradeTitle'),
    run: diagnostics.value?.trade ?? null,
    nextRunAt: info.value?.nextRuns.trade ?? null
  }
])

function diagnosticRetryQueue(cardKey: 'exchange' | 'trade'): SchedulerRetryQueueItem[] {
  return diagnostics.value?.retryQueue[cardKey] ?? []
}

function diagnosticStatusColor(status: SchedulerRunStatus): 'success' | 'warning' | 'error' | 'neutral' {
  if (status === 'success') return 'success'
  if (status === 'partial') return 'warning'
  if (status === 'error') return 'error'
  return 'neutral'
}

function diagnosticStatusLabel(status: SchedulerRunStatus): string {
  return t(`serverInfo.diagnostics.status.${status}`)
}

function formatDateTime(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '—'
  return new Date(ts).toLocaleString(locale.value)
}

function formatDuration(ms?: number): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)} s`
  const minutes = Math.floor(seconds / 60)
  const remaining = Math.round(seconds % 60)
  return `${minutes} min ${remaining} s`
}

function diagnosticSuccessCount(run: SchedulerRunDiagnostic): number {
  return run.results.filter(result => result.ok).length
}

function diagnosticTradeProfileLabel(profileId: string): string {
  const profile = info.value?.trackedItems.items.find(item => item.id === profileId)
  return profile ? trackedProfileLabel(profile) : profileId || t('serverInfo.diagnostics.unknownProfile')
}

function diagnosticQueryLabel(cardKey: 'exchange' | 'trade', queryKey: string): string {
  if (cardKey === 'exchange') {
    return (EXCHANGE_TYPES as string[]).includes(queryKey)
      ? t(`categories.${queryKey}`)
      : t('serverInfo.diagnostics.unknownCategory')
  }
  return diagnosticTradeProfileLabel(queryKey)
}

function diagnosticRetryLabel(cardKey: 'exchange' | 'trade', item: SchedulerRetryQueueItem): string {
  return diagnosticQueryLabel(cardKey, item.queryKey)
}

function diagnosticTimeline(cardKey: 'exchange' | 'trade'): SchedulerTimelineItem[] {
  const rows = [...(diagnostics.value?.timeline[cardKey] ?? [])]
  if (cardKey === 'exchange') {
    const order = new Map((info.value?.snapshots.types ?? []).map((type, index) => [type as string, index]))
    return rows.sort((a, b) => (
      (order.get(a.queryKey) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.queryKey) ?? Number.MAX_SAFE_INTEGER)
      || a.league.localeCompare(b.league)
    ))
  }
  const order = new Map((info.value?.trackedItems.items ?? []).map((item, index) => [item.id, index]))
  return rows.sort((a, b) => (
    (order.get(a.queryKey) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.queryKey) ?? Number.MAX_SAFE_INTEGER)
    || a.league.localeCompare(b.league)
  ))
}

function timelineEntryClass(entry: SchedulerTimelineEntry): string {
  if (entry.ok) return 'bg-success'
  if (entry.queued) return 'bg-warning'
  return 'bg-error'
}

function timelineUptime(entries: SchedulerTimelineEntry[]): string {
  if (!entries.length) return '—'
  const okCount = entries.filter(entry => entry.ok).length
  return `${Math.round((okCount / entries.length) * 100)}%`
}

function timelineEntryText(entry: SchedulerTimelineEntry): string {
  const status = entry.ok
    ? t('serverInfo.diagnostics.ok')
    : (entry.queued ? t('serverInfo.diagnostics.failedQueued') : t('serverInfo.diagnostics.failed'))
  const parts = [formatDateTime(entry.runAt), status]
  if (entry.retried) parts.push(t('serverInfo.diagnostics.retryAttempt', { count: entry.attempts ?? 2 }))
  if (entry.points !== undefined) parts.push(t('serverInfo.diagnostics.snapshotCount', { count: entry.points }))
  if (entry.durationMs !== undefined) parts.push(t('serverInfo.diagnostics.duration', { duration: formatDuration(entry.durationMs) }))
  if (entry.error) parts.push(entry.error)
  return parts.join(' · ')
}

function timelineEntryTooltip(entry: SchedulerTimelineEntry): string {
  const text = timelineEntryText(entry)
  return entry.ok ? text : `${text} · ${t('serverInfo.diagnostics.copyHint')}`
}

async function copyTimelineEntry(entry: SchedulerTimelineEntry): Promise<void> {
  if (entry.ok) return
  const text = timelineEntryText(entry)
  try {
    if (!navigator.clipboard) throw new Error('Clipboard unavailable')
    await navigator.clipboard.writeText(text)
    toast.add({
      title: t('serverInfo.diagnostics.copiedTitle'),
      color: 'success'
    })
  } catch {
    toast.add({
      title: t('serverInfo.diagnostics.copyFailed'),
      color: 'error'
    })
  }
}

useSeoMeta({
  title: () => t('serverInfo.title'),
  description: () => t('serverInfo.subtitle')
})
</script>

<template>
  <UContainer class="py-6 sm:py-8 lg:py-10">
    <div class="space-y-6 lg:space-y-8">
      <section class="space-y-2 max-w-2xl">
        <h1 class="text-3xl sm:text-4xl font-semibold tracking-tight text-highlighted">
          {{ t('serverInfo.title') }}
        </h1>
        <p class="text-sm sm:text-[15px] leading-6 text-muted">
          {{ t('serverInfo.subtitle') }}
        </p>
      </section>

      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="t('serverInfo.loadErrorTitle')"
        :description="t('serverInfo.loadErrorDescription')"
        class="rounded-xl"
      />

      <div
        v-else-if="pending && !info"
        class="flex items-center justify-center gap-2 rounded-xl border border-default bg-elevated/60 py-14 text-sm text-muted"
      >
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin text-primary"
        />
        {{ t('serverInfo.loading') }}
      </div>

      <template v-else-if="info">
        <div class="grid gap-4 lg:grid-cols-2">
          <UCard
            :ui="{
              root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
              header: 'p-4 sm:p-5 border-b border-default/80 bg-elevated/30',
              body: 'p-4 sm:p-5 space-y-4'
            }"
          >
            <template #header>
              <div class="space-y-1">
                <h2 class="text-base font-semibold text-highlighted">
                  {{ t('serverInfo.snapshotTitle') }}
                </h2>
                <p class="text-xs text-muted">
                  {{ t('serverInfo.snapshotSubtitle') }}
                </p>
              </div>
            </template>

            <dl class="divide-y divide-default/70 text-sm">
              <div class="flex items-center justify-between gap-4 py-2">
                <dt class="text-muted">
                  {{ t('serverInfo.provider') }}
                </dt>
                <dd class="font-medium text-highlighted">
                  {{ info.provider }}
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-2">
                <dt class="text-muted">
                  {{ t('serverInfo.database') }}
                </dt>
                <dd class="font-medium text-highlighted">
                  {{ databaseLabel }}
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-2">
                <dt class="text-muted">
                  {{ t('serverInfo.interval') }}
                </dt>
                <dd class="font-medium text-highlighted tabular-nums">
                  {{ snapshotInterval }}
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-2">
                <dt class="text-muted">
                  {{ t('serverInfo.retention') }}
                </dt>
                <dd class="font-medium text-highlighted tabular-nums">
                  {{ t('serverInfo.retentionValue', { count: info.snapshots.retentionDays }) }}
                </dd>
              </div>
              <div class="flex items-start justify-between gap-4 py-2">
                <dt class="text-muted shrink-0">
                  {{ t('serverInfo.leagues') }}
                </dt>
                <dd class="font-medium text-highlighted text-right">
                  {{ snapshotLeagues }}
                </dd>
              </div>
              <div class="flex items-start justify-between gap-4 py-2">
                <dt class="text-muted shrink-0">
                  {{ t('serverInfo.types') }}
                </dt>
                <dd class="font-medium text-highlighted text-right">
                  {{ snapshotTypes }}
                </dd>
              </div>
            </dl>

            <p class="text-xs text-muted">
              {{ t('serverInfo.snapshotNote') }}
            </p>
          </UCard>

          <UCard
            :ui="{
              root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
              header: 'p-4 sm:p-5 border-b border-default/80 bg-elevated/30',
              body: 'p-4 sm:p-5 space-y-3'
            }"
          >
            <template #header>
              <div class="space-y-1">
                <h2 class="text-base font-semibold text-highlighted">
                  {{ t('serverInfo.featuresTitle') }}
                </h2>
              </div>
            </template>

            <dl class="divide-y divide-default/70 text-sm">
              <div class="flex items-center justify-between gap-4 py-2.5">
                <dt class="text-muted">
                  {{ t('serverInfo.appVersion') }}
                </dt>
                <dd class="font-mono text-xs font-medium text-highlighted">
                  v{{ info.version }}
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-2.5">
                <dt class="text-muted">
                  {{ t('serverInfo.demo') }}
                </dt>
                <dd>
                  <UBadge
                    :color="info.demoEnabled ? 'success' : 'neutral'"
                    variant="subtle"
                    size="sm"
                  >
                    {{ info.demoEnabled ? t('serverInfo.enabled') : t('serverInfo.disabled') }}
                  </UBadge>
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-2.5">
                <dt class="text-muted">
                  {{ t('serverInfo.tradeScheduler') }}
                </dt>
                <dd>
                  <UBadge
                    :color="info.tradeEnabled ? 'success' : 'neutral'"
                    variant="subtle"
                    size="sm"
                  >
                    {{ info.tradeEnabled ? t('serverInfo.enabled') : t('serverInfo.disabled') }}
                  </UBadge>
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-2.5">
                <dt class="text-muted">
                  {{ t('serverInfo.tradeSearch') }}
                </dt>
                <dd>
                  <UBadge
                    :color="info.tradeSearchEnabled ? 'success' : 'neutral'"
                    variant="subtle"
                    size="sm"
                  >
                    {{ info.tradeSearchEnabled ? t('serverInfo.enabled') : t('serverInfo.disabled') }}
                  </UBadge>
                </dd>
              </div>
            </dl>
          </UCard>
        </div>

        <UCard
          :ui="{
            root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
            header: 'p-4 sm:p-5 border-b border-default/80 bg-elevated/30',
            body: 'p-4 sm:p-5'
          }"
        >
          <template #header>
            <div class="space-y-1">
              <h2 class="text-base font-semibold text-highlighted">
                {{ t('serverInfo.diagnosticsTitle') }}
              </h2>
              <p class="text-xs text-muted">
                {{ t('serverInfo.diagnosticsSubtitle') }}
              </p>
            </div>
          </template>

          <div class="grid gap-4 lg:grid-cols-2">
            <section
              v-for="card in diagnosticCards"
              :key="card.key"
              class="flex min-w-0 flex-col gap-3 rounded-xl border border-default/80 bg-default/20 p-4"
            >
              <div class="space-y-2">
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="text-sm font-semibold text-highlighted">
                    {{ card.title }}
                  </h3>
                  <template v-if="card.run">
                    <UBadge
                      :color="diagnosticStatusColor(card.run.status)"
                      variant="subtle"
                      size="sm"
                    >
                      {{ diagnosticStatusLabel(card.run.status) }}
                    </UBadge>
                    <UBadge
                      v-if="card.run.rateLimited"
                      color="warning"
                      variant="subtle"
                      size="sm"
                    >
                      {{ t('serverInfo.diagnostics.rateLimited') }}
                    </UBadge>
                  </template>
                </div>
                <div
                  v-if="card.run || card.nextRunAt"
                  class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted"
                >
                  <span v-if="card.run">{{ t('serverInfo.diagnostics.lastRun', { time: formatDateTime(card.run.finishedAt) }) }}</span>
                  <span v-if="card.run">{{ t('serverInfo.diagnostics.duration', { duration: formatDuration(card.run.durationMs) }) }}</span>
                  <span v-if="card.run?.results.length">
                    {{ t('serverInfo.diagnostics.successCount', { success: diagnosticSuccessCount(card.run), total: card.run.results.length }) }}
                  </span>
                  <span v-if="card.nextRunAt">{{ t('serverInfo.diagnostics.nextRun', { time: formatDateTime(card.nextRunAt) }) }}</span>
                </div>
              </div>

              <div
                v-if="diagnosticRetryQueue(card.key).length"
                class="space-y-1.5"
              >
                <p class="text-xs font-medium text-highlighted">
                  {{ t('serverInfo.diagnostics.retryQueueTitle', { count: diagnosticRetryQueue(card.key).length }) }}
                </p>
                <div class="max-h-48 divide-y divide-default/60 overflow-y-auto rounded-lg border border-warning/30 bg-warning/5">
                  <div
                    v-for="(item, index) in diagnosticRetryQueue(card.key)"
                    :key="`${card.key}-retry-${index}`"
                    class="flex items-start justify-between gap-3 px-3 py-2"
                  >
                    <div class="min-w-0 flex-1 space-y-0.5">
                      <p class="truncate text-xs font-medium text-highlighted">
                        {{ diagnosticRetryLabel(card.key, item) }}
                        <span class="font-normal text-dimmed">· {{ item.league }}</span>
                      </p>
                      <p class="text-[11px] text-muted">
                        {{ t('serverInfo.diagnostics.nextRetry', { time: formatDateTime(item.nextRetryAt) }) }}
                      </p>
                      <p class="break-words text-[11px] text-error">
                        {{ item.lastError }}
                      </p>
                    </div>
                    <div class="shrink-0 text-right text-[11px] text-dimmed tabular-nums">
                      <p>{{ t('serverInfo.diagnostics.attempts', { count: item.attempts }) }}</p>
                      <p>{{ t('serverInfo.diagnostics.expiresAt', { time: formatDateTime(item.expiresAt) }) }}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div
                v-if="!card.run"
                class="rounded-lg border border-dashed border-default/80 px-3 py-6 text-center text-xs text-muted"
              >
                {{ t('serverInfo.diagnostics.noRun') }}
              </div>

              <template v-else>
                <UAlert
                  v-if="card.run.error"
                  color="error"
                  variant="subtle"
                  icon="i-lucide-circle-alert"
                  :description="t('serverInfo.diagnostics.runError', { error: card.run.error })"
                  class="rounded-lg"
                />
                <p
                  v-else-if="card.run.skipped"
                  class="rounded-lg border border-default/70 bg-elevated/40 px-3 py-2 text-xs text-muted"
                >
                  {{ t('serverInfo.diagnostics.skipped', { reason: card.run.skipped }) }}
                </p>

                <div
                  v-if="diagnosticTimeline(card.key).length"
                  class="space-y-1.5"
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <p class="text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
                      {{ t('serverInfo.diagnostics.timelineTitle') }}
                    </p>
                    <div class="flex items-center gap-2 text-[10px] text-dimmed">
                      <span class="inline-flex items-center gap-1">
                        <span class="size-1.5 rounded-sm bg-success" />
                        {{ t('serverInfo.diagnostics.ok') }}
                      </span>
                      <span class="inline-flex items-center gap-1">
                        <span class="size-1.5 rounded-sm bg-warning" />
                        {{ t('serverInfo.diagnostics.queued') }}
                      </span>
                      <span class="inline-flex items-center gap-1">
                        <span class="size-1.5 rounded-sm bg-error" />
                        {{ t('serverInfo.diagnostics.failed') }}
                      </span>
                    </div>
                  </div>
                  <div class="divide-y divide-default/60 rounded-lg border border-default/70 bg-elevated/40">
                    <div
                      v-for="item in diagnosticTimeline(card.key)"
                      :key="`${card.key}-${item.league}-${item.queryKey}`"
                      class="grid gap-1 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3"
                    >
                      <div class="min-w-0">
                        <p class="truncate text-xs font-medium text-highlighted">
                          {{ diagnosticQueryLabel(card.key, item.queryKey) }}
                        </p>
                        <p class="truncate text-[10px] text-dimmed">
                          {{ item.league }}
                        </p>
                      </div>
                      <div class="flex items-center gap-2 sm:justify-end">
                        <div class="flex items-center gap-0.5">
                          <UTooltip
                            v-for="(entry, index) in item.entries"
                            :key="`${item.queryKey}-${index}`"
                            :text="timelineEntryTooltip(entry)"
                            :delay-duration="250"
                          >
                            <span
                              class="inline-block h-5 w-1.5 rounded-[2px] transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                              :class="[timelineEntryClass(entry), entry.ok ? 'cursor-default' : 'cursor-pointer']"
                              :role="entry.ok ? undefined : 'button'"
                              :tabindex="entry.ok ? undefined : 0"
                              :aria-label="timelineEntryTooltip(entry)"
                              @click="copyTimelineEntry(entry)"
                              @keydown.enter="copyTimelineEntry(entry)"
                              @keydown.space.prevent="copyTimelineEntry(entry)"
                            />
                          </UTooltip>
                        </div>
                        <span class="w-8 text-right text-[10px] text-dimmed tabular-nums">
                          {{ timelineUptime(item.entries) }}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                <p
                  v-else-if="!card.run.error && !card.run.skipped"
                  class="text-xs text-muted"
                >
                  {{ t('serverInfo.diagnostics.noResults') }}
                </p>
              </template>
            </section>
          </div>
        </UCard>

        <UCard
          :ui="{
            root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
            header: 'p-4 sm:p-5 border-b border-default/80 bg-elevated/30',
            body: 'p-4 sm:p-5 space-y-4'
          }"
        >
          <template #header>
            <div class="space-y-1">
              <h2 class="text-base font-semibold text-highlighted">
                {{ t('serverInfo.trackedTitle') }}
              </h2>
              <p class="text-xs text-muted">
                {{ t('serverInfo.trackedSubtitle') }}
              </p>
            </div>
          </template>

          <div class="grid gap-2 text-xs sm:grid-cols-2">
            <p class="text-muted">
              {{ t('serverInfo.trackedInterval') }}:
              <span class="font-medium text-highlighted tabular-nums">{{ trackedInterval }}</span>
            </p>
            <p class="text-muted sm:text-right">
              {{ t('serverInfo.trackedConfig') }}:
              <span class="font-mono text-dimmed break-all">{{ info.trackedItems.configPath }}</span>
            </p>
          </div>

          <UAlert
            v-if="!info.tradeEnabled"
            color="neutral"
            variant="subtle"
            icon="i-lucide-info"
            :description="t('serverInfo.trackedDisabled')"
            class="rounded-lg"
          />

          <UAlert
            v-else-if="!info.trackedItems.items.length"
            color="neutral"
            variant="subtle"
            icon="i-lucide-info"
            :description="t('serverInfo.trackedEmpty')"
            class="rounded-lg"
          />

          <div
            v-else
            class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
          >
            <div
              v-for="item in info.trackedItems.items"
              :key="item.id"
              class="flex flex-col gap-2 rounded-lg border border-default/70 bg-default/30 p-3"
            >
              <div class="min-w-0 space-y-1">
                <p class="truncate text-sm font-medium text-highlighted">
                  {{ trackedProfileLabel(item) }}
                </p>
                <p class="truncate font-mono text-[11px] text-dimmed">
                  {{ t('serverInfo.trackedId', { id: item.id }) }}
                </p>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <UBadge
                  color="neutral"
                  variant="subtle"
                  size="sm"
                >
                  {{ trackedProfileRarity(item) }}
                </UBadge>
                <UBadge
                  v-if="item.minItemLevel !== undefined"
                  color="neutral"
                  variant="subtle"
                  size="sm"
                >
                  {{ t('serverInfo.trackedLevel', { value: item.minItemLevel }) }}
                </UBadge>
                <UBadge
                  v-if="item.minQuality !== undefined && item.minQuality > 0"
                  color="neutral"
                  variant="subtle"
                  size="sm"
                >
                  {{ t('serverInfo.trackedQuality', { value: item.minQuality }) }}
                </UBadge>
                <UBadge
                  v-if="item.corrupted === true"
                  color="neutral"
                  variant="subtle"
                  size="sm"
                >
                  {{ t('serverInfo.trackedCorrupted') }}
                </UBadge>
              </div>
              <UButton
                :to="trackedItemLink(item)"
                color="neutral"
                variant="outline"
                size="xs"
                icon="i-lucide-chart-candlestick"
                class="mt-auto self-start cursor-pointer"
              >
                {{ t('serverInfo.trackedViewHistory') }}
              </UButton>
            </div>
          </div>
        </UCard>
      </template>
    </div>
  </UContainer>
</template>
