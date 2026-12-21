<script setup lang="ts">
import type { SchedulerRetryQueueItem, SchedulerRunDiagnostic, SchedulerRunStatus, SchedulerTimelineBucket, SchedulerTimelineItem, ServerInfoResponse, TrackedItemProfile } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, formatSnapshotIntervalLabel } from '~~/shared/types/constants'
import { formatCountdown } from '~/utils/countdown'
import { formatRunDuration, scheduleState, type ScheduleState, type TimelineRowView } from '~/utils/serverInfoStatus'
import { trackedProfileLabel } from '~/utils/trackedProfile'

const props = defineProps<{
  info: ServerInfoResponse
  nowMs: number | null
}>()

const { t } = useI18n()
const { formatDateTime: formatLocal } = useLocalDateTime()
const info = computed(() => props.info)
const nowMs = computed(() => props.nowMs)

function retryCountdownLabel(item: SchedulerRetryQueueItem): string {
  if (nowMs.value === null) return ''
  const remaining = item.nextRetryAt - nowMs.value
  if (remaining <= 0) return t('serverInfo.diagnostics.due')
  return t('serverInfo.diagnostics.countdown', { countdown: formatCountdown(remaining) })
}

const snapshotInterval = computed(() => formatSnapshotIntervalLabel(info.value.snapshots.intervalMinutes))
const snapshotTypes = computed(() => info.value.snapshots.types.map(type => t(`categories.${type}`)).join(', '))
const snapshotTypesConfig = computed(() => {
  const configured = info.value.snapshots.typesConfig
  return configured.some(entry => entry.toLowerCase().startsWith('preset:')) ? configured.join(', ') : ''
})
const snapshotLeagues = computed(() => info.value.snapshots.leagues.length ? info.value.snapshots.leagues.join(', ') : t('serverInfo.autoLeague'))

const diagnostics = computed(() => info.value?.diagnostics)
const diagnosticCards = computed(() => [
  {
    key: 'exchange' as const,
    title: t('serverInfo.diagnostics.exchangeTitle'),
    run: diagnostics.value?.exchange ?? null,
    nextRunAt: info.value?.nextRuns.exchange ?? null,
    schedule: scheduleState(info.value?.nextRuns.exchange ?? null, info.value?.snapshots.intervalMinutes ?? 60, nowMs.value)
  },
  {
    key: 'trade' as const,
    title: t('serverInfo.diagnostics.tradeTitle'),
    run: diagnostics.value?.trade ?? null,
    nextRunAt: info.value?.nextRuns.trade ?? null,
    schedule: scheduleState(info.value?.nextRuns.trade ?? null, info.value?.trackedItems.intervalMinutes ?? 120, nowMs.value)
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
  return formatLocal(ts)
}

function diagnosticSuccessCount(run: SchedulerRunDiagnostic): number {
  return run.results.filter(result => result.ok).length
}

function diagnosticTradeProfileLabel(profileId: string): string {
  const profile: TrackedItemProfile | undefined = info.value?.trackedItems.items.find(item => item.id === profileId)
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

function timelineLastSuccessAt(buckets: SchedulerTimelineBucket[]): number | undefined {
  let latest: number | undefined
  for (const bucket of buckets) {
    for (const attempt of bucket.attempts) {
      if (!attempt.ok || !Number.isFinite(attempt.runAt) || attempt.runAt <= 0) continue
      if (latest === undefined || attempt.runAt > latest) latest = attempt.runAt
    }
  }
  return latest
}

function timelineUptime(buckets: SchedulerTimelineBucket[]): string {
  const decided = buckets.filter(bucket => bucket.status === 'success' || bucket.status === 'failed')
  if (!decided.length) return '—'
  const okCount = decided.filter(bucket => bucket.status === 'success').length
  return `${Math.round((okCount / decided.length) * 100)}%`
}

function timelineCopyHeader(cardKey: 'exchange' | 'trade', item: SchedulerTimelineItem, label: string): string[] {
  const subject = cardKey === 'trade' && label !== item.queryKey ? `${label} (${item.queryKey})` : label
  const meta = [`${t('serverInfo.appVersion')}: v${info.value.version}`]
  if (cardKey === 'exchange' && info.value.provider) meta.unshift(`${t('serverInfo.provider')}: ${info.value.provider}`)
  return [
    [t(`serverInfo.diagnostics.${cardKey}Title`), subject, item.league].join(' · '),
    meta.join(' · ')
  ]
}

function buildTimelineRows(cardKey: 'exchange' | 'trade'): TimelineRowView[] {
  const order = cardKey === 'exchange'
    ? new Map(info.value.snapshots.types.map((type, index) => [type as string, index]))
    : new Map(info.value.trackedItems.items.map((item, index) => [item.id, index]))
  return [...(info.value.diagnostics.timeline[cardKey] ?? [])]
    .sort((a, b) => (
      (order.get(a.queryKey) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.queryKey) ?? Number.MAX_SAFE_INTEGER)
      || a.league.localeCompare(b.league)
    ))
    .map((item) => {
      const label = diagnosticQueryLabel(cardKey, item.queryKey)
      const lastSuccessAt = timelineLastSuccessAt(item.buckets)
      return {
        key: `${cardKey}-${item.league}-${item.queryKey}`,
        label,
        league: item.league,
        lastSuccessAt,
        lastSuccessLabel: lastSuccessAt ? t('serverInfo.diagnostics.lastSuccess', { time: formatDateTime(lastSuccessAt) }) : '',
        uptime: timelineUptime(item.buckets),
        buckets: item.buckets,
        copyHeader: timelineCopyHeader(cardKey, item, label)
      }
    })
}

const ggg = computed(() => {
  const status = info.value.gggExchange
  if (!status) return null
  const run = status.lastRun
  const schedule: ScheduleState | null = status.running
    ? { at: status.running.startedAt, running: true }
    : status.nextRunAt !== null ? { at: status.nextRunAt, running: false } : null
  return {
    status,
    run,
    schedule,
    storedHours: run ? run.results.reduce((most, result) => Math.max(most, result.points ?? 0), 0) : 0
  }
})

/** Cached so the per-second countdown re-render does not rebuild or re-sort the timelines. */
const timelineRows = computed<Record<'exchange' | 'trade', TimelineRowView[]>>(() => ({
  exchange: buildTimelineRows('exchange'),
  trade: buildTimelineRows('trade')
}))
</script>

<template>
  <div class="space-y-6">
    <section class="border border-default bg-elevated">
      <header class="border-b border-default px-4 py-3 sm:px-5">
        <div class="space-y-1">
          <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('serverInfo.snapshotTitle') }}
          </h2>
          <p class="text-xs text-muted">
            {{ t('serverInfo.snapshotSubtitle') }}
          </p>
        </div>
      </header>
      <div class="p-4 sm:p-5 space-y-4">
        <dl class="divide-y divide-default text-sm">
          <div class="flex items-center justify-between gap-4 py-2">
            <dt class="text-muted">
              {{ t('serverInfo.interval') }}
            </dt>
            <dd class="font-medium text-highlighted tabular-nums">
              {{ snapshotInterval }}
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
              <span
                v-if="snapshotTypesConfig"
                class="block font-mono text-[11px] font-normal text-dimmed"
              >{{ snapshotTypesConfig }}</span>
            </dd>
          </div>
        </dl>

        <DashboardServerSnapshotBudget :budget="info.snapshots.budget" />

        <p class="text-xs text-muted">
          {{ t('serverInfo.snapshotNote') }}
        </p>
      </div>
    </section>

    <section class="border border-default bg-elevated">
      <header class="border-b border-default px-4 py-3 sm:px-5">
        <div class="space-y-1">
          <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('serverInfo.diagnosticsTitle') }}
          </h2>
          <p class="text-xs text-muted">
            {{ t('serverInfo.diagnosticsSubtitle') }}
          </p>
        </div>
      </header>
      <div>
        <div class="grid divide-y divide-default lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <section
            v-for="card in diagnosticCards"
            :key="card.key"
            class="flex min-w-0 flex-col gap-3 p-4 sm:p-5"
          >
            <div class="space-y-2">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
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
                <ServerInfoScheduleBadge
                  v-if="card.schedule && nowMs !== null"
                  :schedule="card.schedule"
                  :now-ms="nowMs"
                  class="ms-auto"
                />
              </div>
              <div
                v-if="card.run || card.nextRunAt"
                class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted"
              >
                <span v-if="card.run">{{ t('serverInfo.diagnostics.lastRun', { time: formatDateTime(card.run.finishedAt) }) }}</span>
                <span v-if="card.run">{{ t('serverInfo.diagnostics.duration', { duration: formatRunDuration(card.run.durationMs) }) }}</span>
                <span v-if="card.run?.results.length">
                  {{ t('serverInfo.diagnostics.successCount', { success: diagnosticSuccessCount(card.run), total: card.run.results.length }) }}
                </span>
                <span v-if="card.schedule">{{ t('serverInfo.diagnostics.nextRun', { time: formatDateTime(card.schedule.at) }) }}</span>
              </div>
            </div>

            <div
              v-if="diagnosticRetryQueue(card.key).length"
              class="space-y-1.5"
            >
              <p class="text-xs font-medium text-highlighted">
                {{ t('serverInfo.diagnostics.retryQueueTitle', { count: diagnosticRetryQueue(card.key).length }) }}
              </p>
              <div class="max-h-48 divide-y divide-default overflow-y-auto border border-warning/30 bg-warning/5">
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
                      <span
                        v-if="nowMs !== null"
                        class="font-mono text-highlighted tabular-nums"
                      >· {{ retryCountdownLabel(item) }}</span>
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
              class="border border-dashed border-default px-3 py-6 text-center text-xs text-muted"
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
              />
              <p
                v-else-if="card.run.skipped"
                class="border border-default bg-muted px-3 py-2 text-xs text-muted"
              >
                {{ t('serverInfo.diagnostics.skipped', { reason: card.run.skipped }) }}
              </p>

              <ServerInfoSchedulerTimeline
                v-if="timelineRows[card.key].length"
                :rows="timelineRows[card.key]"
              />
              <p
                v-else-if="!card.run.error && !card.run.skipped"
                class="text-xs text-muted"
              >
                {{ t('serverInfo.diagnostics.noResults') }}
              </p>
            </template>
          </section>
        </div>
      </div>
    </section>

    <section
      v-if="ggg"
      class="border border-default bg-elevated"
    >
      <header class="border-b border-default px-4 py-3 sm:px-5">
        <div class="flex flex-wrap items-center gap-2">
          <div class="min-w-0 flex-1 space-y-1">
            <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
              {{ t('serverInfo.ggg.title') }}
            </h2>
            <p class="text-xs text-muted">
              {{ t('serverInfo.ggg.schedulerSubtitle') }}
            </p>
          </div>
          <UBadge
            v-if="ggg.run"
            :color="diagnosticStatusColor(ggg.run.status)"
            variant="subtle"
            size="sm"
          >
            {{ diagnosticStatusLabel(ggg.run.status) }}
          </UBadge>
          <ServerInfoScheduleBadge
            v-if="ggg.schedule && nowMs !== null"
            :schedule="ggg.schedule"
            :now-ms="nowMs"
          />
        </div>
      </header>
      <div class="p-4 sm:p-5 space-y-3">
        <p
          v-if="!ggg.status.enabled"
          class="text-xs text-muted"
        >
          {{ t('serverInfo.ggg.disabledHint') }}
        </p>
        <template v-else>
          <div
            v-if="ggg.run || ggg.schedule"
            class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted"
          >
            <span v-if="ggg.run">{{ t('serverInfo.diagnostics.lastRun', { time: formatDateTime(ggg.run.finishedAt) }) }}</span>
            <span v-if="ggg.run">{{ t('serverInfo.diagnostics.duration', { duration: formatRunDuration(ggg.run.durationMs) }) }}</span>
            <span v-if="ggg.run">{{ t('serverInfo.ggg.lastRunHours', { count: ggg.storedHours }) }}</span>
            <span v-if="ggg.schedule && !ggg.schedule.running">{{ t('serverInfo.diagnostics.nextRun', { time: formatDateTime(ggg.schedule.at) }) }}</span>
          </div>
          <UAlert
            v-if="ggg.run?.error"
            color="error"
            variant="subtle"
            icon="i-lucide-circle-alert"
            :description="t('serverInfo.diagnostics.runError', { error: ggg.run.error })"
          />
          <p
            v-else-if="ggg.run?.skipped"
            class="border border-default bg-muted px-3 py-2 text-xs text-muted"
          >
            {{ t('serverInfo.diagnostics.skipped', { reason: ggg.run.skipped }) }}
          </p>
          <ServerInfoGggExchangeProgress :status="ggg.status" />
        </template>
      </div>
    </section>
  </div>
</template>
