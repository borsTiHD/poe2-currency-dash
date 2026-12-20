<script setup lang="ts">
import type { SchedulerRetryQueueItem, SchedulerRunDiagnostic, SchedulerRunStatus, SchedulerTimelineBucket, SchedulerTimelineBucketStatus, SchedulerTimelineEntry, SchedulerTimelineItem, ServerInfoResponse, TrackedItemProfile } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, formatSnapshotIntervalLabel } from '~~/shared/types/constants'
import { formatCountdown, nextOccurrence } from '~/utils/countdown'
import { RUN_GRACE_MS } from '~/utils/serverInfoStatus'
import { trackedProfileLabel } from '~/utils/trackedProfile'

const props = defineProps<{
  info: ServerInfoResponse
  nowMs: number | null
}>()

const { t, locale } = useI18n()
const toast = useToast()
const info = computed(() => props.info)
const nowMs = computed(() => props.nowMs)

interface ScheduleState {
  at: number
  running: boolean
}

function scheduleState(nextRunAt: number | null, intervalMinutes: number): ScheduleState | null {
  if (nextRunAt === null) return null
  if (nowMs.value === null) return { at: nextRunAt, running: false }
  const intervalMs = intervalMinutes * 60_000
  const at = nextOccurrence(nextRunAt, intervalMs, nowMs.value)
  const previous = at - intervalMs
  return { at, running: previous >= nextRunAt && nowMs.value - previous < RUN_GRACE_MS }
}

function countdownLabel(state: ScheduleState): string {
  if (state.running) return t('serverInfo.diagnostics.runningNow')
  if (nowMs.value === null) return ''
  return t('serverInfo.diagnostics.countdown', { countdown: formatCountdown(state.at - nowMs.value) })
}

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
    schedule: scheduleState(info.value?.nextRuns.exchange ?? null, info.value?.snapshots.intervalMinutes ?? 60)
  },
  {
    key: 'trade' as const,
    title: t('serverInfo.diagnostics.tradeTitle'),
    run: diagnostics.value?.trade ?? null,
    nextRunAt: info.value?.nextRuns.trade ?? null,
    schedule: scheduleState(info.value?.nextRuns.trade ?? null, info.value?.trackedItems.intervalMinutes ?? 120)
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

type TimelineRow = SchedulerTimelineItem & { lastSuccessAt?: number }

function diagnosticTimeline(cardKey: 'exchange' | 'trade'): TimelineRow[] {
  const rows: TimelineRow[] = (diagnostics.value?.timeline[cardKey] ?? []).map(item => ({
    ...item,
    lastSuccessAt: timelineLastSuccessAt(item.buckets)
  }))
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

const timelineBucketClasses: Record<SchedulerTimelineBucketStatus, string> = {
  success: 'bg-success',
  pending: 'bg-warning',
  failed: 'bg-error',
  empty: 'bg-accented'
}

const timelineStatusTextClasses: Record<SchedulerTimelineBucketStatus, string> = {
  success: 'text-success',
  pending: 'text-warning',
  failed: 'text-error',
  empty: 'text-muted'
}

function timelineUptime(buckets: SchedulerTimelineBucket[]): string {
  const decided = buckets.filter(bucket => bucket.status === 'success' || bucket.status === 'failed')
  if (!decided.length) return '—'
  const okCount = decided.filter(bucket => bucket.status === 'success').length
  return `${Math.round((okCount / decided.length) * 100)}%`
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(locale.value)
}

function timelineBucketRange(bucket: SchedulerTimelineBucket): string {
  return `${formatDateTime(bucket.start)} – ${formatTime(bucket.end)}`
}

function timelineBucketStatusLabel(bucket: SchedulerTimelineBucket): string {
  return t(`serverInfo.diagnostics.bucketStatus.${bucket.status}`)
}

function timelineBucketSummary(bucket: SchedulerTimelineBucket): string {
  if (!bucket.attempts.length) return ''
  const parts = [t('serverInfo.diagnostics.checkCount', { count: bucket.attempts.length })]
  const failedCount = bucket.attempts.filter(attempt => !attempt.ok).length
  if (failedCount) parts.push(t('serverInfo.diagnostics.failedCount', { count: failedCount }))
  const retryCount = bucket.attempts.filter(attempt => attempt.retried).length
  if (retryCount) parts.push(t('serverInfo.diagnostics.retryCount', { count: retryCount }))
  return parts.join(' · ')
}

function timelineAttemptText(attempt: SchedulerTimelineEntry): string {
  const status = attempt.ok
    ? t('serverInfo.diagnostics.ok')
    : (attempt.queued ? t('serverInfo.diagnostics.failedQueued') : t('serverInfo.diagnostics.failed'))
  const parts = [formatTime(attempt.runAt), status]
  if (attempt.retried) parts.push(t('serverInfo.diagnostics.retryAttempt', { count: attempt.attempts ?? 2 }))
  if (attempt.points !== undefined) parts.push(t('serverInfo.diagnostics.snapshotCount', { count: attempt.points }))
  if (attempt.durationMs !== undefined) parts.push(t('serverInfo.diagnostics.duration', { duration: formatDuration(attempt.durationMs) }))
  if (attempt.error) parts.push(attempt.error)
  return parts.join(' · ')
}

function timelineBucketHeadline(bucket: SchedulerTimelineBucket): string {
  const summary = timelineBucketSummary(bucket)
  return summary ? `${timelineBucketStatusLabel(bucket)} · ${summary}` : timelineBucketStatusLabel(bucket)
}

function timelineBucketText(bucket: SchedulerTimelineBucket, separator: string): string {
  return [
    timelineBucketRange(bucket),
    timelineBucketHeadline(bucket),
    ...bucket.attempts.map(timelineAttemptText)
  ].join(separator)
}

function timelineBucketCopyable(bucket: SchedulerTimelineBucket): boolean {
  return bucket.status === 'failed' || bucket.status === 'pending'
}

function timelineCopyHeader(cardKey: 'exchange' | 'trade', item: SchedulerTimelineItem): string[] {
  const queryLabel = diagnosticQueryLabel(cardKey, item.queryKey)
  const subject = cardKey === 'trade' && queryLabel !== item.queryKey
    ? `${queryLabel} (${item.queryKey})`
    : queryLabel
  const meta = [`${t('serverInfo.appVersion')}: v${info.value?.version ?? ''}`]
  if (cardKey === 'exchange' && info.value?.provider) meta.unshift(`${t('serverInfo.provider')}: ${info.value.provider}`)
  return [
    [t(`serverInfo.diagnostics.${cardKey}Title`), subject, item.league].join(' · '),
    meta.join(' · ')
  ]
}

async function copyTimelineBucket(cardKey: 'exchange' | 'trade', item: SchedulerTimelineItem, bucket: SchedulerTimelineBucket): Promise<void> {
  if (!timelineBucketCopyable(bucket)) return
  const text = [...timelineCopyHeader(cardKey, item), timelineBucketText(bucket, '\n')].join('\n')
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
</script>

<template>
  <div class="space-y-6">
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
                <UBadge
                  v-if="card.schedule && nowMs !== null"
                  :color="card.schedule.running ? 'warning' : 'primary'"
                  variant="subtle"
                  size="sm"
                  :icon="card.schedule.running ? 'i-lucide-loader-circle' : 'i-lucide-timer'"
                  class="ms-auto font-mono tabular-nums"
                  :title="t('serverInfo.diagnostics.nextRun', { time: formatDateTime(card.schedule.at) })"
                >
                  {{ countdownLabel(card.schedule) }}
                </UBadge>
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

              <div
                v-if="diagnosticTimeline(card.key).length"
                class="space-y-1.5"
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <p class="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                    {{ t('serverInfo.diagnostics.timelineTitle') }}
                  </p>
                  <div class="flex items-center gap-2 text-[11px] text-dimmed">
                    <span class="inline-flex items-center gap-1">
                      <span class="size-1.5 rounded-sm bg-success" />
                      {{ t('serverInfo.diagnostics.ok') }}
                    </span>
                    <span class="inline-flex items-center gap-1">
                      <span class="size-1.5 rounded-sm bg-warning" />
                      {{ t('serverInfo.diagnostics.retryPending') }}
                    </span>
                    <span class="inline-flex items-center gap-1">
                      <span class="size-1.5 rounded-sm bg-error" />
                      {{ t('serverInfo.diagnostics.failed') }}
                    </span>
                    <span class="inline-flex items-center gap-1">
                      <span class="size-1.5 rounded-sm bg-accented" />
                      {{ t('serverInfo.diagnostics.noCheck') }}
                    </span>
                  </div>
                </div>
                <div class="divide-y divide-default border border-default">
                  <div
                    v-for="item in diagnosticTimeline(card.key)"
                    :key="`${card.key}-${item.league}-${item.queryKey}`"
                    class="grid gap-1 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3"
                  >
                    <div class="min-w-0">
                      <p class="truncate text-xs font-medium text-highlighted">
                        {{ diagnosticQueryLabel(card.key, item.queryKey) }}
                      </p>
                      <p class="truncate text-[11px] text-dimmed">
                        {{ item.league }}
                        <template v-if="item.lastSuccessAt">
                          · <time
                            class="tabular-nums"
                            :datetime="new Date(item.lastSuccessAt).toISOString()"
                          >{{ t('serverInfo.diagnostics.lastSuccess', { time: formatDateTime(item.lastSuccessAt) }) }}</time>
                        </template>
                      </p>
                    </div>
                    <div class="flex items-center gap-2 sm:justify-end">
                      <div class="flex items-center gap-0.5">
                        <UTooltip
                          v-for="bucket in item.buckets"
                          :key="`${item.queryKey}-${bucket.start}`"
                          :delay-duration="250"
                          :ui="{ content: 'h-auto max-w-sm flex-col items-start py-2' }"
                        >
                          <span
                            class="inline-block h-5 w-1.5 transition-opacity hover:opacity-75"
                            :class="[timelineBucketClasses[bucket.status], timelineBucketCopyable(bucket) ? 'cursor-pointer' : 'cursor-default']"
                            :role="timelineBucketCopyable(bucket) ? 'button' : undefined"
                            :tabindex="timelineBucketCopyable(bucket) ? 0 : undefined"
                            :aria-label="timelineBucketText(bucket, ' · ')"
                            @click="copyTimelineBucket(card.key, item, bucket)"
                            @keydown.enter="copyTimelineBucket(card.key, item, bucket)"
                            @keydown.space.prevent="copyTimelineBucket(card.key, item, bucket)"
                          />
                          <template #content>
                            <div class="space-y-1 text-xs leading-5">
                              <p class="font-medium text-highlighted tabular-nums">
                                {{ timelineBucketRange(bucket) }}
                              </p>
                              <p :class="timelineStatusTextClasses[bucket.status]">
                                {{ timelineBucketHeadline(bucket) }}
                              </p>
                              <ul
                                v-if="bucket.attempts.length"
                                class="space-y-0.5 text-muted"
                              >
                                <li
                                  v-for="(attempt, attemptIndex) in bucket.attempts"
                                  :key="`${bucket.start}-${attemptIndex}`"
                                  class="break-words tabular-nums"
                                >
                                  {{ timelineAttemptText(attempt) }}
                                </li>
                              </ul>
                              <p
                                v-if="timelineBucketCopyable(bucket)"
                                class="text-dimmed"
                              >
                                {{ t('serverInfo.diagnostics.copyHint') }}
                              </p>
                            </div>
                          </template>
                        </UTooltip>
                      </div>
                      <span class="w-8 text-right text-[11px] text-dimmed tabular-nums">
                        {{ timelineUptime(item.buckets) }}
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
      </div>
    </section>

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
  </div>
</template>
