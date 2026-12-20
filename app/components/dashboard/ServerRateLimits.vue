<script setup lang="ts">
import type { RateLimitActivityBucket, RateLimitStatusResponse, UpstreamHostRateLimit } from '~~/shared/types/poe'
import {
  ACTIVITY_COLORS,
  ACTIVITY_REQUEST_KINDS,
  RATE_LIMIT_REFRESH_MS,
  formatCountdown,
  formatPeriod,
  hitRate,
  hostStatusColor,
  remainingMs,
  summarizeActivity,
  usageColor,
  usageShare
} from '~/utils/rateLimits'

const { t, locale } = useI18n()
const colorMode = useColorMode()

const receivedAt = ref(0)
const mounted = ref(false)
const now = ref(Date.now())
const { data, error, refresh, pending } = useFetch<RateLimitStatusResponse>('/api/server-info/rate-limits', {
  key: 'server-rate-limits',
  server: false,
  onResponse() {
    receivedAt.value = Date.now()
  }
})

let refreshTimer: ReturnType<typeof setInterval> | null = null
let clockTimer: ReturnType<typeof setInterval> | null = null

function refreshIfVisible() {
  if (document.visibilityState === 'visible') void refresh()
}

onMounted(() => {
  mounted.value = true
  refreshTimer = setInterval(refreshIfVisible, RATE_LIMIT_REFRESH_MS)
  clockTimer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
  document.addEventListener('visibilitychange', refreshIfVisible)
})

onBeforeUnmount(() => {
  if (refreshTimer) clearInterval(refreshTimer)
  if (clockTimer) clearInterval(clockTimer)
  document.removeEventListener('visibilitychange', refreshIfVisible)
})

const dark = computed(() => colorMode.value === 'dark')
const numberFormat = computed(() => new Intl.NumberFormat(locale.value))

function remaining(until: number | null): number {
  if (!data.value) return 0
  return remainingMs(until, data.value.generatedAt, receivedAt.value, now.value)
}

function ago(ts: number | null): string {
  if (!ts || !data.value) return t('serverInfo.rateLimits.never')
  const seconds = Math.max(0, Math.round((data.value.generatedAt - ts + now.value - receivedAt.value) / 1000))
  if (seconds < 60) return t('serverInfo.rateLimits.secondsAgo', { count: seconds })
  if (seconds < 3600) return t('serverInfo.rateLimits.minutesAgo', { count: Math.floor(seconds / 60) })
  return new Date(ts).toLocaleString(locale.value)
}

function formatNumber(value: number): string {
  return numberFormat.value.format(value)
}

const updatedLabel = computed(() => {
  if (!receivedAt.value) return ''
  return t('serverInfo.rateLimits.updated', { count: Math.max(0, Math.round((now.value - receivedAt.value) / 1000)) })
})

const startedLabel = computed(() => data.value ? new Date(data.value.startedAt).toLocaleString(locale.value) : '')

function hostStatus(host: UpstreamHostRateLimit) {
  const blockedMs = remaining(host.cooldownUntil)
  const status = host.status === 'blocked' && blockedMs <= 0 ? 'free' : host.status
  const icon = status === 'blocked' ? 'i-lucide-octagon-x' : status === 'busy' ? 'i-lucide-gauge' : 'i-lucide-circle-check'
  return { status, color: hostStatusColor(status), icon, blockedMs }
}

function hostNextSlotMs(host: UpstreamHostRateLimit): number {
  return remaining(host.interactive.nextSlotAt)
}

const tradeCooldownMs = computed(() => remaining(data.value?.trade.cooldownUntil ?? null))

const historyHitRate = computed(() => {
  const history = data.value?.caches.history
  return history ? hitRate(history.hits, history.hits + history.misses) : null
})

const exchangeHitRate = computed(() => {
  const exchange = data.value?.caches.exchange
  return exchange ? hitRate(exchange.requests - exchange.upstreamFetches, exchange.requests) : null
})

const activity = computed<RateLimitActivityBucket[]>(() => data.value?.activity.buckets ?? [])
const totals = computed(() => summarizeActivity(activity.value))
const scaleMax = computed(() => Math.max(1, totals.value.peak))
const activeIndex = ref<number | null>(null)
const activeBucket = computed(() => activeIndex.value === null ? null : activity.value[activeIndex.value] ?? null)

function seriesColor(kind: typeof ACTIVITY_REQUEST_KINDS[number]): string {
  return dark.value ? ACTIVITY_COLORS[kind].dark : ACTIVITY_COLORS[kind].light
}

function segmentHeight(value: number): string {
  return `${(value / scaleMax.value) * 100}%`
}

function minuteLabel(ts: number): string {
  return new Date(ts).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
}

function onChartKey(event: KeyboardEvent) {
  const last = activity.value.length - 1
  if (last < 0) return
  if (event.key === 'ArrowLeft') activeIndex.value = Math.max(0, (activeIndex.value ?? last + 1) - 1)
  else if (event.key === 'ArrowRight') activeIndex.value = Math.min(last, (activeIndex.value ?? -1) + 1)
  else if (event.key === 'Escape') activeIndex.value = null
  else return
  event.preventDefault()
}

const legend = computed(() => [
  ...ACTIVITY_REQUEST_KINDS.map(kind => ({ key: kind, label: t(`serverInfo.rateLimits.activity.${kind}`), value: totals.value[kind], color: seriesColor(kind), status: null })),
  { key: 'rejected', label: t('serverInfo.rateLimits.activity.rejected'), value: totals.value.rejected, color: null, status: 'warning' as const },
  { key: 'rateLimited', label: t('serverInfo.rateLimits.activity.rateLimited'), value: totals.value.rateLimited, color: null, status: 'error' as const }
])
</script>

<template>
  <section class="border border-default bg-elevated">
    <header class="flex flex-wrap items-start justify-between gap-3 border-b border-default px-4 py-3 sm:px-5">
      <div class="space-y-1">
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
          {{ t('serverInfo.rateLimits.title') }}
        </h2>
        <p class="text-xs text-muted">
          {{ t('serverInfo.rateLimits.subtitle') }}
        </p>
      </div>
      <div class="flex items-center gap-2 text-xs text-dimmed">
        <span
          v-if="updatedLabel"
          aria-live="off"
        >{{ updatedLabel }}</span>
        <UButton
          color="neutral"
          variant="ghost"
          size="xs"
          icon="i-lucide-refresh-cw"
          :loading="mounted && pending"
          :aria-label="t('serverInfo.rateLimits.refresh')"
          class="cursor-pointer"
          @click="refresh()"
        />
      </div>
    </header>

    <div class="space-y-5 p-4 sm:p-5">
      <UAlert
        v-if="error && !data"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="t('serverInfo.rateLimits.loadError')"
      />
      <div
        v-else-if="!data"
        class="flex items-center gap-2 text-sm text-muted"
      >
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin text-primary"
        />
        {{ t('serverInfo.loading') }}
      </div>

      <template v-else>
        <div class="space-y-2">
          <h3 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('serverInfo.rateLimits.providersTitle') }}
          </h3>
          <p class="layout-hint text-xs text-muted">
            {{ data.upstream.interactiveLimit > 0
              ? t('serverInfo.rateLimits.providersHelp', { limit: data.upstream.interactiveLimit, window: formatPeriod(data.upstream.interactiveWindowMs) })
              : t('serverInfo.rateLimits.providersHelpSchedulerOnly') }}
          </p>
          <p
            v-if="!data.upstream.hosts.length"
            class="text-sm text-muted"
          >
            {{ t('serverInfo.rateLimits.noProviderRequests') }}
          </p>
          <div
            v-else
            class="grid gap-3 lg:grid-cols-2"
          >
            <div
              v-for="host in data.upstream.hosts"
              :key="host.host"
              class="flex flex-col gap-3 border border-default bg-default p-3"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-mono text-sm font-medium text-highlighted">{{ host.host }}</span>
                <UBadge
                  :color="hostStatus(host).color"
                  variant="subtle"
                  size="sm"
                  :icon="hostStatus(host).icon"
                >
                  {{ t(`serverInfo.rateLimits.status.${hostStatus(host).status}`) }}
                  <span
                    v-if="hostStatus(host).blockedMs > 0"
                    class="font-mono tabular-nums"
                  >· {{ formatCountdown(hostStatus(host).blockedMs) }}</span>
                </UBadge>
              </div>

              <div class="space-y-1.5">
                <div class="flex items-baseline justify-between gap-2 text-xs">
                  <span class="text-muted">{{ t('serverInfo.rateLimits.userBudget', { window: formatPeriod(host.interactive.windowMs) }) }}</span>
                  <span class="font-mono tabular-nums text-highlighted">{{ host.interactive.used }} / {{ host.interactive.limit }}</span>
                </div>
                <UProgress
                  :model-value="usageShare(host.interactive.used, host.interactive.limit) * 100"
                  :color="usageColor(host.interactive.used, host.interactive.limit)"
                  size="sm"
                />
                <p class="text-xs text-muted">
                  <template v-if="host.interactive.limit === 0">
                    {{ t('serverInfo.rateLimits.userBudgetOff') }}
                  </template>
                  <template v-else-if="hostNextSlotMs(host) > 0">
                    {{ t('serverInfo.rateLimits.nextSlot', { time: formatCountdown(hostNextSlotMs(host)) }) }}
                  </template>
                  <template v-else>
                    {{ t('serverInfo.rateLimits.slotsFree', { count: Math.max(0, host.interactive.limit - host.interactive.used) }) }}
                  </template>
                </p>
              </div>

              <dl class="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                <dt class="text-muted">
                  {{ t('serverInfo.rateLimits.queue') }}
                </dt>
                <dd class="text-right font-mono tabular-nums text-highlighted">
                  {{ t('serverInfo.rateLimits.queueValue', { scheduler: host.queued.scheduler, users: host.queued.interactive }) }}
                </dd>
                <dt class="text-muted">
                  {{ t('serverInfo.rateLimits.spacing') }}
                </dt>
                <dd class="text-right font-mono tabular-nums text-highlighted">
                  {{ formatPeriod(host.minIntervalMs) }}
                </dd>
                <dt class="text-muted">
                  {{ t('serverInfo.rateLimits.lastRequest') }}
                </dt>
                <dd class="text-right text-highlighted">
                  {{ ago(host.lastRequestAt) }}
                </dd>
                <dt class="text-muted">
                  {{ t('serverInfo.rateLimits.lastRateLimited') }}
                </dt>
                <dd
                  class="text-right"
                  :class="host.lastRateLimitedAt ? 'text-error' : 'text-highlighted'"
                >
                  {{ ago(host.lastRateLimitedAt) }}
                </dd>
                <dt class="text-muted">
                  {{ t('serverInfo.rateLimits.totals') }}
                </dt>
                <dd class="text-right font-mono tabular-nums text-highlighted">
                  {{ t('serverInfo.rateLimits.totalsValue', { requests: formatNumber(host.totals.requests), limited: formatNumber(host.totals.rateLimited), rejected: formatNumber(host.totals.rejected) }) }}
                </dd>
                <dt class="text-muted">
                  {{ t('serverInfo.rateLimits.averageWait') }}
                </dt>
                <dd class="text-right font-mono tabular-nums text-highlighted">
                  {{ host.totals.averageWaitMs === null ? '—' : `${formatNumber(Math.round(host.totals.averageWaitMs / 100) / 10)} s` }}
                </dd>
              </dl>
            </div>
          </div>
        </div>

        <div
          v-if="data.trade.enabled"
          class="grid gap-3 lg:grid-cols-2"
        >
          <div class="flex flex-col gap-3 border border-default bg-default p-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
                {{ t('serverInfo.rateLimits.tradeTitle') }}
              </h3>
              <UBadge
                :color="tradeCooldownMs > 0 ? 'error' : 'success'"
                variant="subtle"
                size="sm"
                :icon="tradeCooldownMs > 0 ? 'i-lucide-octagon-x' : 'i-lucide-circle-check'"
              >
                {{ tradeCooldownMs > 0 ? t('serverInfo.rateLimits.status.blocked') : t('serverInfo.rateLimits.status.free') }}
                <span
                  v-if="tradeCooldownMs > 0"
                  class="font-mono tabular-nums"
                >· {{ formatCountdown(tradeCooldownMs) }}</span>
              </UBadge>
            </div>
            <p class="layout-hint text-xs text-muted">
              {{ t('serverInfo.rateLimits.tradeHelp') }}
            </p>
            <div
              v-for="rule in data.trade.rules"
              :key="`${rule.kind}-${rule.periodMs}`"
              class="space-y-1"
            >
              <div class="flex items-baseline justify-between gap-2 text-xs">
                <span class="text-muted">
                  {{ t(`serverInfo.rateLimits.tradeKind.${rule.kind}`) }} · {{ formatPeriod(rule.periodMs) }}
                  <span
                    v-if="!rule.fromServer"
                    class="text-dimmed"
                  >({{ t('serverInfo.rateLimits.tradeDefaultRule') }})</span>
                </span>
                <span class="font-mono tabular-nums text-highlighted">{{ rule.used }} / {{ rule.maxHits }}</span>
              </div>
              <UProgress
                :model-value="usageShare(rule.used, rule.maxHits) * 100"
                :color="usageColor(rule.used, rule.maxHits)"
                size="sm"
              />
            </div>
            <dl class="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <dt class="text-muted">
                {{ t('serverInfo.rateLimits.lastRequest') }}
              </dt>
              <dd class="text-right text-highlighted">
                {{ ago(data.trade.lastRequestAt) }}
              </dd>
              <dt class="text-muted">
                {{ t('serverInfo.rateLimits.totals') }}
              </dt>
              <dd class="text-right font-mono tabular-nums text-highlighted">
                {{ t('serverInfo.rateLimits.tradeTotalsValue', { requests: formatNumber(data.trade.totals.requests), limited: formatNumber(data.trade.totals.rateLimited) }) }}
              </dd>
            </dl>
          </div>

          <div class="flex flex-col gap-3 border border-default bg-default p-3">
            <h3 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
              {{ t('serverInfo.rateLimits.searchTitle') }}
            </h3>
            <p
              v-if="!data.trade.search.enabled"
              class="text-sm text-muted"
            >
              {{ t('serverInfo.disabled') }}
            </p>
            <template v-else>
              <div class="space-y-1">
                <div class="flex items-baseline justify-between gap-2 text-xs">
                  <span class="text-muted">{{ t('serverInfo.rateLimits.searchRunning') }}</span>
                  <span class="font-mono tabular-nums text-highlighted">{{ data.trade.search.running }} / {{ data.trade.search.maxConcurrent }}</span>
                </div>
                <UProgress
                  :model-value="usageShare(data.trade.search.running, data.trade.search.maxConcurrent) * 100"
                  :color="usageColor(data.trade.search.running, data.trade.search.maxConcurrent)"
                  size="sm"
                />
              </div>
              <div class="space-y-1">
                <div class="flex items-baseline justify-between gap-2 text-xs">
                  <span class="text-muted">{{ t('serverInfo.rateLimits.searchPerMinute') }}</span>
                  <span class="font-mono tabular-nums text-highlighted">{{ data.trade.search.startedLastMinute }} / {{ data.trade.search.maxPerMinute }}</span>
                </div>
                <UProgress
                  :model-value="usageShare(data.trade.search.startedLastMinute, data.trade.search.maxPerMinute) * 100"
                  :color="usageColor(data.trade.search.startedLastMinute, data.trade.search.maxPerMinute)"
                  size="sm"
                />
              </div>
              <p class="layout-hint text-xs text-muted">
                {{ t('serverInfo.rateLimits.searchHelp', { seconds: data.trade.search.cooldownSeconds }) }}
              </p>
            </template>
          </div>
        </div>

        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1 border border-default bg-default p-3">
            <p class="text-xs text-muted">
              {{ t('serverInfo.rateLimits.exchangeCache') }}
            </p>
            <p class="font-mono text-xl font-semibold tabular-nums text-highlighted">
              {{ exchangeHitRate === null ? '—' : `${exchangeHitRate} %` }}
            </p>
            <p class="text-xs text-dimmed">
              {{ t('serverInfo.rateLimits.exchangeCacheDetail', { requests: formatNumber(data.caches.exchange.requests), fetches: formatNumber(data.caches.exchange.upstreamFetches) }) }}
            </p>
          </div>
          <div class="space-y-1 border border-default bg-default p-3">
            <p class="text-xs text-muted">
              {{ t('serverInfo.rateLimits.historyCache') }}
            </p>
            <p class="font-mono text-xl font-semibold tabular-nums text-highlighted">
              {{ historyHitRate === null ? '—' : `${historyHitRate} %` }}
            </p>
            <p class="text-xs text-dimmed">
              {{ t('serverInfo.rateLimits.historyCacheDetail', { hits: formatNumber(data.caches.history.hits), total: formatNumber(data.caches.history.hits + data.caches.history.misses), entries: formatNumber(data.caches.history.entries) }) }}
            </p>
          </div>
        </div>

        <div class="space-y-3">
          <div class="space-y-1">
            <h3 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
              {{ t('serverInfo.rateLimits.activityTitle') }}
            </h3>
            <p class="layout-hint text-xs text-muted">
              {{ t('serverInfo.rateLimits.activityHelp') }}
            </p>
          </div>

          <ul class="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <li
              v-for="item in legend"
              :key="item.key"
              class="flex items-center gap-1.5"
            >
              <span
                v-if="item.color"
                class="inline-block size-2.5 rounded-xs"
                :style="{ backgroundColor: item.color }"
              />
              <UIcon
                v-else
                :name="item.status === 'error' ? 'i-lucide-octagon-x' : 'i-lucide-triangle-alert'"
                class="size-3.5"
                :class="item.status === 'error' ? 'text-error' : 'text-warning'"
              />
              <span class="text-muted">{{ item.label }}</span>
              <span class="font-mono tabular-nums text-highlighted">{{ formatNumber(item.value) }}</span>
            </li>
          </ul>

          <div
            class="relative outline-none focus-visible:ring-2 focus-visible:ring-primary"
            tabindex="0"
            role="img"
            :aria-label="t('serverInfo.rateLimits.activityAria', { scheduler: totals.scheduler, users: totals.interactive, trade: totals.trade, rejected: totals.rejected, limited: totals.rateLimited })"
            @keydown="onChartKey"
            @mouseleave="activeIndex = null"
            @blur="activeIndex = null"
          >
            <div class="flex items-stretch gap-1">
              <div class="flex w-6 shrink-0 flex-col justify-between text-right font-mono text-[10px] tabular-nums text-dimmed">
                <span>{{ scaleMax }}</span>
                <span>0</span>
              </div>
              <div class="flex h-28 flex-1 items-end gap-0.5 border-b border-default">
                <div
                  v-for="(bucket, index) in activity"
                  :key="bucket.t"
                  class="flex h-full min-w-0 flex-1 flex-col-reverse gap-0.5"
                  :class="activeIndex === index ? 'bg-accented/60' : ''"
                  @mouseenter="activeIndex = index"
                >
                  <template
                    v-for="kind in ACTIVITY_REQUEST_KINDS"
                    :key="kind"
                  >
                    <div
                      v-if="bucket[kind] > 0"
                      class="w-full rounded-t-[3px]"
                      :style="{ height: segmentHeight(bucket[kind]), backgroundColor: seriesColor(kind) }"
                    />
                  </template>
                </div>
              </div>
            </div>
            <div class="ml-7 flex h-3.5 gap-0.5 pt-0.5">
              <div
                v-for="(bucket, index) in activity"
                :key="bucket.t"
                class="flex min-w-0 flex-1 justify-center"
                @mouseenter="activeIndex = index"
              >
                <UIcon
                  v-if="bucket.rateLimited > 0"
                  name="i-lucide-octagon-x"
                  class="size-3 text-error"
                />
                <UIcon
                  v-else-if="bucket.rejected > 0"
                  name="i-lucide-triangle-alert"
                  class="size-3 text-warning"
                />
              </div>
            </div>
            <div class="ml-7 flex justify-between text-[10px] text-dimmed">
              <span>{{ activity.length ? minuteLabel(activity[0]!.t) : '' }}</span>
              <span>{{ t('serverInfo.rateLimits.now') }}</span>
            </div>
          </div>

          <p
            class="min-h-4 text-xs"
            aria-live="polite"
          >
            <template v-if="activeBucket">
              <span class="font-medium text-highlighted">{{ minuteLabel(activeBucket.t) }}</span>
              <span class="text-muted">
                · {{ t('serverInfo.rateLimits.activity.scheduler') }} {{ activeBucket.scheduler }}
                · {{ t('serverInfo.rateLimits.activity.interactive') }} {{ activeBucket.interactive }}
                · {{ t('serverInfo.rateLimits.activity.trade') }} {{ activeBucket.trade }}
                · {{ t('serverInfo.rateLimits.activity.rejected') }} {{ activeBucket.rejected }}
                · {{ t('serverInfo.rateLimits.activity.rateLimited') }} {{ activeBucket.rateLimited }}
              </span>
            </template>
            <span
              v-else
              class="layout-hint text-dimmed"
            >{{ t('serverInfo.rateLimits.activityHover') }}</span>
          </p>
        </div>

        <p class="layout-hint text-xs text-dimmed">
          {{ t('serverInfo.rateLimits.processNote', { started: startedLabel }) }}
        </p>
      </template>
    </div>
  </section>
</template>
