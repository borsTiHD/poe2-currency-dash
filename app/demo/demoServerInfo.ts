import type {
  ExchangeType,
  SchedulerRetryQueueItem,
  SchedulerRunDiagnostic,
  SchedulerRunResult,
  SchedulerTimelineBucket,
  SchedulerTimelineEntry,
  SchedulerTimelineItem,
  RateLimitActivityBucket,
  RateLimitStatusResponse,
  ServerInfoResponse,
  UpdateStatusResponse
} from '~~/shared/types/poe'
import { DEFAULT_TRADE_ITEM_INTERVAL_MINUTES, formatSnapshotIntervalLabel } from '~~/shared/types/constants'
import { demoHash, demoRandom } from '~~/shared/utils/demoHistory'
import { APP_REPOSITORY_URL } from '~~/shared/utils/userAgent'
import { DEMO_TRACKED_PROFILES } from './demoTrade'
import { demoFixtureIndex, loadDemoFixtureCategory } from './fixture'

const SNAPSHOT_INTERVAL_MINUTES = 60
const TRADE_INTERVAL_MINUTES = DEFAULT_TRADE_ITEM_INTERVAL_MINUTES
const TIMELINE_INTERVAL_COUNT = 24
const DEMO_SNAPSHOT_TYPES: ExchangeType[] = ['Currency', 'Runes', 'Essences']
const RATE_LIMIT_ERROR = 'GGG trade rate limit reached (Retry-After 60s)'
const MINUTE_MS = 60 * 1000

interface TimelineOptions {
  queryKey: string
  intervalMinutes: number
  now: number
  /** Index (0 = oldest) of buckets that only have a failed attempt. */
  failed?: number[]
  /** Index of buckets without any attempt. */
  empty?: number[]
  /** The current bucket failed and waits for a queued retry. */
  pendingCurrent?: boolean
  points?: number
}

function bucketStart(now: number, intervalMinutes: number): number {
  const ms = intervalMinutes * MINUTE_MS
  return Math.floor(now / ms) * ms
}

function timelineItem(options: TimelineOptions): SchedulerTimelineItem {
  const intervalMs = options.intervalMinutes * MINUTE_MS
  const firstStart = bucketStart(options.now, options.intervalMinutes) - (TIMELINE_INTERVAL_COUNT - 1) * intervalMs
  const rng = demoRandom(demoHash(options.queryKey))
  const buckets: SchedulerTimelineBucket[] = []
  for (let index = 0; index < TIMELINE_INTERVAL_COUNT; index++) {
    const start = firstStart + index * intervalMs
    const end = start + intervalMs
    const runAt = Math.min(start + (15 + rng() * 40) * 1000, options.now)
    const durationMs = Math.round(400 + rng() * 2600)
    const current = index === TIMELINE_INTERVAL_COUNT - 1
    if (options.empty?.includes(index)) {
      buckets.push({ start, end, status: 'empty', attempts: [] })
    } else if (current && options.pendingCurrent) {
      buckets.push({ start, end, status: 'pending', attempts: [{ runAt, ok: false, durationMs, attempts: 1, queued: true, error: RATE_LIMIT_ERROR }] })
    } else if (options.failed?.includes(index)) {
      const attempts: SchedulerTimelineEntry[] = [
        { runAt, ok: false, durationMs, attempts: 1, queued: true, error: RATE_LIMIT_ERROR },
        { runAt: Math.min(runAt + 5 * MINUTE_MS, end - 1000), ok: false, durationMs, attempts: 2, retried: true, error: 'Upstream request timed out after 15000 ms' }
      ]
      buckets.push({ start, end, status: 'failed', attempts })
    } else {
      buckets.push({ start, end, status: 'success', attempts: [{ runAt, ok: true, durationMs, points: options.points }] })
    }
  }
  return { league: demoFixtureIndex.league.id, queryKey: options.queryKey, buckets }
}

function lastRun(task: string, now: number, intervalMinutes: number, results: SchedulerRunResult[], extra: Partial<SchedulerRunDiagnostic> = {}): SchedulerRunDiagnostic {
  const startedAt = bucketStart(now, intervalMinutes) + 15_000
  const durationMs = results.reduce((sum, result) => sum + (result.durationMs ?? 0), 0)
  const okCount = results.filter(result => result.ok).length
  return {
    task,
    startedAt,
    finishedAt: startedAt + durationMs,
    status: okCount === results.length ? 'success' : okCount ? 'partial' : 'error',
    durationMs,
    interval: formatSnapshotIntervalLabel(intervalMinutes),
    results,
    ...extra
  }
}

const HOUR_MS = 60 * MINUTE_MS

/** Plausible server-info payload for the static demo build (no real scheduler behind it). */
export async function demoServerInfo(version: string, now = Date.now()): Promise<ServerInfoResponse> {
  const league = demoFixtureIndex.league.id
  const types = DEMO_SNAPSHOT_TYPES.filter(type => demoFixtureIndex.types.includes(type))
  const lineCounts = await Promise.all(types.map(async type => (await loadDemoFixtureCategory(type))?.lines.length ?? 0))

  const exchangeResults: SchedulerRunResult[] = types.map((type, index) => ({
    league,
    type,
    ok: true,
    points: lineCounts[index],
    durationMs: 900 + (demoHash(type) % 2200),
    attempts: 1
  }))
  const rateLimitedProfile = DEMO_TRACKED_PROFILES[DEMO_TRACKED_PROFILES.length - 1]!
  const tradeResults: SchedulerRunResult[] = DEMO_TRACKED_PROFILES.map((profile) => {
    const failed = profile.id === rateLimitedProfile.id
    return failed
      ? { league, profileId: profile.id, ok: false, durationMs: 650, attempts: 1, queued: true, nextRetryAt: now + 12 * MINUTE_MS, error: RATE_LIMIT_ERROR }
      : { league, profileId: profile.id, ok: true, price: 0.01 + (demoHash(profile.id) % 300) / 1000, sampleCount: 20, totalMatches: 40 + (demoHash(profile.id) % 900), durationMs: 2400 + (demoHash(profile.id) % 3000), attempts: 1 }
  })
  const retryItem: SchedulerRetryQueueItem = {
    task: 'snapshot:trade-items',
    league,
    queryKey: rateLimitedProfile.id,
    attempts: 1,
    firstFailedAt: now - 3 * MINUTE_MS,
    lastAttemptAt: now - 3 * MINUTE_MS,
    nextRetryAt: now + 12 * MINUTE_MS,
    expiresAt: bucketStart(now, TRADE_INTERVAL_MINUTES) + TRADE_INTERVAL_MINUTES * MINUTE_MS,
    lastError: RATE_LIMIT_ERROR
  }

  return {
    version,
    provider: demoFixtureIndex.provider,
    contact: 'set',
    database: 'sqlite',
    databaseSize: { totalBytes: 48_234_496, walBytes: 4_120_032, freeBytes: 1_048_576, tables: [], snapshotCount: 6_480, projectedBytes: 231_735_296, retentionDays: 125 },
    tradeEnabled: true,
    snapshots: {
      intervalMinutes: SNAPSHOT_INTERVAL_MINUTES,
      retentionDays: 125,
      leagues: [league],
      types,
      typesConfig: types,
      budget: {
        leagueCount: 1,
        leaguesAutomatic: false,
        typeCount: types.length,
        gggTypeCount: 0,
        requestsPerRun: types.length,
        requestsPerHour: Math.round(types.length * 60 / SNAPSHOT_INTERVAL_MINUTES * 10) / 10,
        minIntervalMs: 5000,
        estimatedRunMs: Math.max(0, types.length - 1) * 5000,
        intervalMs: SNAPSHOT_INTERVAL_MINUTES * MINUTE_MS,
        status: 'ok',
        interactive: { requestLimit: 8, windowMinutes: 5, maxWaitSeconds: 30 }
      }
    },
    trackedItems: {
      intervalMinutes: TRADE_INTERVAL_MINUTES,
      configPath: '/data/tracked-items.json',
      items: DEMO_TRACKED_PROFILES
    },
    diagnostics: {
      exchange: lastRun('snapshot:exchange', now, SNAPSHOT_INTERVAL_MINUTES, exchangeResults, {
        provider: demoFixtureIndex.provider,
        leagues: [league],
        types
      }),
      trade: lastRun('snapshot:trade-items', now, TRADE_INTERVAL_MINUTES, tradeResults, {
        leagues: [league],
        configPath: '/data/tracked-items.json',
        rateLimited: true
      }),
      retryQueue: { exchange: [], trade: [retryItem] },
      timeline: {
        exchange: types.map((type, index) => timelineItem({
          queryKey: type,
          intervalMinutes: SNAPSHOT_INTERVAL_MINUTES,
          now,
          points: lineCounts[index],
          failed: index === 0 ? [9] : [],
          empty: index === types.length - 1 ? [0, 1] : []
        })),
        trade: DEMO_TRACKED_PROFILES.map(profile => timelineItem({
          queryKey: profile.id,
          intervalMinutes: TRADE_INTERVAL_MINUTES,
          now,
          pendingCurrent: profile.id === rateLimitedProfile.id,
          failed: profile.id === DEMO_TRACKED_PROFILES[1]!.id ? [14] : []
        }))
      }
    },
    gggExchange: {
      enabled: true,
      running: null,
      nextRunAt: Math.floor(now / HOUR_MS) * HOUR_MS + HOUR_MS + 5 * MINUTE_MS,
      retentionDays: 125,
      totalBytes: 214 * 61_000,
      pairsMode: 'reference',
      backfill: true,
      gapFill: { state: 'active', snapshots: 96 },
      prices: { state: 'off', categories: 0 },
      latestPublishedHour: Math.floor(now / HOUR_MS) * HOUR_MS - HOUR_MS,
      items: 712,
      leagues: [{
        league,
        state: 'complete',
        expectedHours: 214,
        estimatedRemainingMs: null,
        bytes: 214 * 61_000,
        projectedBytes: 125 * 24 * 61_000,
        hours: 214,
        firstHour: Math.floor(now / HOUR_MS) * HOUR_MS - 214 * HOUR_MS,
        lastHour: Math.floor(now / HOUR_MS) * HOUR_MS - HOUR_MS,
        lastPairCount: 1874,
        behindHours: 0
      }],
      coverage: [{
        league,
        latestHour: Math.floor(now / HOUR_MS) * HOUR_MS - HOUR_MS,
        hours: 24,
        traded: 686,
        matched: 684,
        unknownCount: 0,
        unknown: [],
        withoutLineCount: 2,
        withoutLine: ['Auric Gold', 'Raw Bloodstone']
      }],
      lastRun: {
        task: 'snapshot:ggg-exchange',
        startedAt: Math.floor(now / HOUR_MS) * HOUR_MS + 5 * MINUTE_MS,
        finishedAt: Math.floor(now / HOUR_MS) * HOUR_MS + 5 * MINUTE_MS + 2400,
        status: 'success',
        durationMs: 2400,
        leagues: [league],
        results: [{ league, ok: true, points: 1 }]
      }
    },
    alerts: {
      enabled: true,
      configPath: '/data/alerts.json',
      channels: [{ id: 'discord', type: 'discord' }],
      rules: [
        {
          id: 'divine-above-300-exalted',
          label: 'Divine Orb above 300 Exalted',
          type: 'Currency',
          itemId: 'divine',
          targetId: 'exalted',
          condition: 'above',
          value: 300,
          cooldownMinutes: 360,
          channels: ['discord'],
          states: [{
            league,
            active: false,
            lastValue: 281,
            lastCheckedAt: bucketStart(now, SNAPSHOT_INTERVAL_MINUTES),
            lastTriggeredAt: now - 3 * 24 * 60 * MINUTE_MS,
            lastDeliveredAt: now - 3 * 24 * 60 * MINUTE_MS,
            lastError: null
          }]
        },
        {
          id: 'divine-drop-10-percent',
          label: 'Divine Orb dropped 10 % in 24 h',
          type: 'Currency',
          itemId: 'divine',
          targetId: 'exalted',
          condition: 'changePercent',
          value: -10,
          windowHours: 24,
          cooldownMinutes: 720,
          channels: ['discord'],
          states: []
        },
        {
          id: 'divine-volume-spike',
          label: 'Divine Orb exchange volume doubled',
          type: 'Currency',
          itemId: 'divine',
          targetId: 'exalted',
          condition: 'gggVolumeChange',
          value: 100,
          cooldownMinutes: 720,
          channels: ['discord'],
          states: [{
            league,
            active: false,
            lastValue: 18.4,
            lastCheckedAt: Math.floor(now / HOUR_MS) * HOUR_MS,
            lastTriggeredAt: null,
            lastDeliveredAt: null,
            lastError: null
          }]
        }
      ]
    },
    nextRuns: {
      exchange: bucketStart(now, SNAPSHOT_INTERVAL_MINUTES) + SNAPSHOT_INTERVAL_MINUTES * MINUTE_MS,
      trade: bucketStart(now, TRADE_INTERVAL_MINUTES) + TRADE_INTERVAL_MINUTES * MINUTE_MS
    },
    serverTime: now
  }
}

/** The demo is deployed with every release, so it is always up to date. */
export function demoUpdateStatus(version: string, now = Date.now()): UpdateStatusResponse {
  return { state: 'current', latest: { version, url: `${APP_REPOSITORY_URL}/releases`, publishedAt: null }, checkedAt: now }
}

const DEMO_ACTIVITY_MINUTES = 60

/** Made-up rate limit status: one busy provider, a GGG cooldown and an hour of activity around the scheduler runs. */
export function demoRateLimits(seed: number, now = Date.now()): RateLimitStatusResponse {
  const random = demoRandom(demoHash(`rate-limits:${seed}`))
  const current = Math.floor(now / MINUTE_MS) * MINUTE_MS
  const buckets: RateLimitActivityBucket[] = []
  for (let index = DEMO_ACTIVITY_MINUTES - 1; index >= 0; index--) {
    const t = current - index * MINUTE_MS
    const minute = new Date(t).getMinutes()
    const schedulerRun = minute < 2
    const tradeRun = minute % TRADE_INTERVAL_MINUTES < 3
    const interactive = random() < 0.35 ? 1 + Math.floor(random() * 3) : 0
    buckets.push({
      t,
      scheduler: schedulerRun ? 6 : 0,
      interactive,
      trade: tradeRun ? 4 + Math.floor(random() * 5) : random() < 0.1 ? 2 : 0,
      ggg: minute === 5 ? 1 : 0,
      rejected: interactive > 2 && random() < 0.5 ? 1 : 0,
      rateLimited: index === 17 ? 1 : 0
    })
  }
  const started = now - 3 * 24 * 60 * MINUTE_MS
  return {
    generatedAt: now,
    startedAt: started,
    upstream: {
      interactiveLimit: 8,
      interactiveWindowMs: 5 * MINUTE_MS,
      hosts: [
        {
          host: 'api.poe2scout.com',
          role: 'provider',
          status: 'free',
          minIntervalMs: 5000,
          lastRequestAt: now - 14 * MINUTE_MS,
          cooldownUntil: null,
          lastRateLimitedAt: null,
          queued: { scheduler: 0, interactive: 0 },
          interactive: { used: 0, limit: 8, windowMs: 5 * MINUTE_MS, maxWaitMs: 30_000, nextSlotAt: null },
          totals: { requests: 74, rateLimited: 0, rejected: 0, averageWaitMs: 1200 }
        },
        {
          host: 'poe.ninja',
          role: 'provider',
          status: 'busy',
          minIntervalMs: 5000,
          lastRequestAt: now - 9000,
          cooldownUntil: null,
          lastRateLimitedAt: now - 17 * MINUTE_MS,
          queued: { scheduler: 0, interactive: 1 },
          interactive: { used: 8, limit: 8, windowMs: 5 * MINUTE_MS, maxWaitMs: 30_000, nextSlotAt: now + 42_000 },
          totals: { requests: 2381, rateLimited: 3, rejected: 27, averageWaitMs: 3400 }
        },
        {
          host: 'web.poecdn.com',
          role: 'gggExchange',
          status: 'free',
          minIntervalMs: 5000,
          lastRequestAt: now - 21 * MINUTE_MS,
          cooldownUntil: null,
          lastRateLimitedAt: null,
          queued: { scheduler: 0, interactive: 0 },
          interactive: { used: 0, limit: 8, windowMs: 5 * MINUTE_MS, maxWaitMs: 30_000, nextSlotAt: null },
          totals: { requests: 214, rateLimited: 0, rejected: 0, averageWaitMs: 900 }
        }
      ]
    },
    trade: {
      enabled: true,
      cooldownUntil: now + 38_000,
      lastRequestAt: now - 22_000,
      spacingMs: 750,
      rules: [
        { kind: 'search', maxHits: 5, periodMs: 10_000, used: 2, fromServer: true },
        { kind: 'search', maxHits: 15, periodMs: 60_000, used: 11, fromServer: true },
        { kind: 'search', maxHits: 30, periodMs: 300_000, used: 30, fromServer: true },
        { kind: 'fetch', maxHits: 12, periodMs: 4_000, used: 1, fromServer: true },
        { kind: 'fetch', maxHits: 16, periodMs: 12_000, used: 4, fromServer: true }
      ],
      totals: { requests: 5120, rateLimited: 2 }
    },
    caches: {
      history: { hits: 1874, misses: 412, entries: 96, points: 48_200 },
      exchange: { requests: 9310, upstreamFetches: 702 }
    },
    activity: { bucketMs: MINUTE_MS, buckets }
  }
}
