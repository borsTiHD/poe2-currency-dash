<script setup lang="ts">
import type { SchedulerTimelineBucket, SchedulerTimelineBucketStatus, SchedulerTimelineEntry } from '~~/shared/types/poe'
import { formatRunDuration, type TimelineRowView } from '~/utils/serverInfoStatus'

const props = defineProps<{
  rows: TimelineRowView[]
}>()

const { t, locale } = useI18n()
const toast = useToast()

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString(locale.value)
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
  if (attempt.durationMs !== undefined) parts.push(t('serverInfo.diagnostics.duration', { duration: formatRunDuration(attempt.durationMs) }))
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

async function copyBucket(row: TimelineRowView, bucket: SchedulerTimelineBucket): Promise<void> {
  if (!timelineBucketCopyable(bucket)) return
  const text = [...row.copyHeader, timelineBucketText(bucket, '\n')].join('\n')
  try {
    if (!navigator.clipboard) throw new Error('Clipboard unavailable')
    await navigator.clipboard.writeText(text)
    toast.add({ title: t('serverInfo.diagnostics.copiedTitle'), color: 'success' })
  } catch {
    toast.add({ title: t('serverInfo.diagnostics.copyFailed'), color: 'error' })
  }
}

interface HoveredBucket {
  row: TimelineRowView
  bucket: SchedulerTimelineBucket
  left: number
  bottom: number
}

const TOOLTIP_EDGE_PX = 180
const hovered = shallowRef<HoveredBucket | null>(null)

function bucketFromEvent(event: Event): { row: TimelineRowView, bucket: SchedulerTimelineBucket, element: HTMLElement } | null {
  const element = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-bucket]')
  if (!element) return null
  const row = props.rows[Number(element.dataset.row)]
  const bucket = row?.buckets[Number(element.dataset.bucket)]
  return row && bucket ? { row, bucket, element } : null
}

function showTooltip(event: Event) {
  const found = bucketFromEvent(event)
  if (!found) return
  if (hovered.value?.bucket === found.bucket) return
  const rect = found.element.getBoundingClientRect()
  const center = rect.left + rect.width / 2
  hovered.value = {
    row: found.row,
    bucket: found.bucket,
    left: Math.min(Math.max(center, TOOLTIP_EDGE_PX), window.innerWidth - TOOLTIP_EDGE_PX),
    bottom: window.innerHeight - rect.top + 6
  }
}

function hideTooltip() {
  hovered.value = null
}

function onClick(event: Event) {
  const found = bucketFromEvent(event)
  if (found) void copyBucket(found.row, found.bucket)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const found = bucketFromEvent(event)
  if (!found || !timelineBucketCopyable(found.bucket)) return
  event.preventDefault()
  void copyBucket(found.row, found.bucket)
}

onMounted(() => window.addEventListener('scroll', hideTooltip, { passive: true, capture: true }))
onBeforeUnmount(() => window.removeEventListener('scroll', hideTooltip, { capture: true }))
</script>

<template>
  <div class="space-y-1.5">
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
    <div
      class="divide-y divide-default border border-default"
      @mouseover="showTooltip"
      @mouseleave="hideTooltip"
      @focusin="showTooltip"
      @focusout="hideTooltip"
      @click="onClick"
      @keydown="onKeydown"
    >
      <div
        v-for="(row, rowIndex) in rows"
        :key="row.key"
        class="grid gap-1 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3"
      >
        <div class="min-w-0">
          <p class="truncate text-xs font-medium text-highlighted">
            {{ row.label }}
          </p>
          <p class="truncate text-[11px] text-dimmed">
            {{ row.league }}
            <template v-if="row.lastSuccessAt">
              · <time
                class="tabular-nums"
                :datetime="new Date(row.lastSuccessAt).toISOString()"
              >{{ row.lastSuccessLabel }}</time>
            </template>
          </p>
        </div>
        <div class="flex items-center gap-2 sm:justify-end">
          <div class="flex items-center gap-0.5">
            <span
              v-for="(bucket, bucketIndex) in row.buckets"
              :key="bucket.start"
              class="inline-block h-5 w-1.5 transition-opacity hover:opacity-75"
              :class="[timelineBucketClasses[bucket.status], timelineBucketCopyable(bucket) ? 'cursor-pointer' : 'cursor-default']"
              :data-row="rowIndex"
              :data-bucket="bucketIndex"
              :role="timelineBucketCopyable(bucket) ? 'button' : 'img'"
              :tabindex="timelineBucketCopyable(bucket) ? 0 : undefined"
              :aria-label="timelineBucketText(bucket, ' · ')"
            />
          </div>
          <span class="w-8 text-right text-[11px] text-dimmed tabular-nums">
            {{ row.uptime }}
          </span>
        </div>
      </div>
    </div>

    <Teleport to="body">
      <div
        v-if="hovered"
        role="tooltip"
        class="pointer-events-none fixed z-50 max-w-sm -translate-x-1/2 rounded-xs bg-default px-2.5 py-2 text-xs leading-5 shadow-lg ring ring-default"
        :style="{ left: `${hovered.left}px`, bottom: `${hovered.bottom}px` }"
      >
        <p class="font-medium text-highlighted tabular-nums">
          {{ timelineBucketRange(hovered.bucket) }}
        </p>
        <p :class="timelineStatusTextClasses[hovered.bucket.status]">
          {{ timelineBucketHeadline(hovered.bucket) }}
        </p>
        <ul
          v-if="hovered.bucket.attempts.length"
          class="space-y-0.5 text-muted"
        >
          <li
            v-for="(attempt, attemptIndex) in hovered.bucket.attempts"
            :key="`${hovered.bucket.start}-${attemptIndex}`"
            class="break-words tabular-nums"
          >
            {{ timelineAttemptText(attempt) }}
          </li>
        </ul>
        <p
          v-if="timelineBucketCopyable(hovered.bucket)"
          class="text-dimmed"
        >
          {{ t('serverInfo.diagnostics.copyHint') }}
        </p>
      </div>
    </Teleport>
  </div>
</template>
