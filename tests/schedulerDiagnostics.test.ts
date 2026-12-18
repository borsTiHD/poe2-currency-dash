import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SchedulerRunResult } from '~~/shared/types/poe'
import {
  EXCHANGE_SNAPSHOT_TASK,
  TIMELINE_INTERVAL_COUNT,
  TRADE_SNAPSHOT_TASK,
  readSchedulerDiagnostics,
  recordSchedulerRun,
  summarizeSchedulerStatus,
  timelineBucketStatus,
  timelineWindowStart
} from '~~/server/utils/schedulerDiagnostics'

const tempDir = mkdtempSync(join(tmpdir(), 'poe2-scheduler-diagnostics-'))
const originalDbPath = process.env.NUXT_DATABASE_PATH
const HOUR = 60 * 60 * 1000
const BASE = Date.UTC(2026, 11, 18, 10, 0, 0)
const intervals = { exchange: 60, trade: 120 }

function readAt(now: number) {
  return readSchedulerDiagnostics({ now, intervalMinutes: intervals })
}

function findItem(items: Awaited<ReturnType<typeof readAt>>['timeline']['exchange'], league: string, queryKey: string) {
  return items.find(item => item.league === league && item.queryKey === queryKey)
}

beforeAll(() => {
  process.env.NUXT_DATABASE_PATH = join(tempDir, 'snapshots.sqlite')
})

afterAll(() => {
  if (originalDbPath === undefined) Reflect.deleteProperty(process.env, 'NUXT_DATABASE_PATH')
  else process.env.NUXT_DATABASE_PATH = originalDbPath
  rmSync(tempDir, { recursive: true, force: true })
})

describe('scheduler diagnostics', () => {
  it('summarizes result statuses', () => {
    expect(summarizeSchedulerStatus([])).toBe('skipped')
    expect(summarizeSchedulerStatus([{ ok: true }, { ok: true }])).toBe('success')
    expect(summarizeSchedulerStatus([{ ok: true }, { ok: false }])).toBe('partial')
    expect(summarizeSchedulerStatus([{ ok: false }])).toBe('error')
  })

  it('persists the latest diagnostic run per scheduler task and updates existing rows', async () => {
    await recordSchedulerRun({
      task: EXCHANGE_SNAPSHOT_TASK,
      startedAt: 1000,
      finishedAt: 1600,
      details: {
        provider: 'poe.ninja',
        interval: '1 h',
        leagues: ['Standard'],
        types: ['Currency', 'Fragments'],
        results: [
          { league: 'Standard', type: 'Currency', ok: true, points: 2, durationMs: 100 },
          { league: 'Standard', type: 'Fragments', ok: false, error: '429 Too Many Requests', durationMs: 500 }
        ]
      }
    })
    await recordSchedulerRun({
      task: TRADE_SNAPSHOT_TASK,
      startedAt: 2000,
      status: 'skipped',
      details: { skipped: 'trade disabled', results: [] }
    })

    let diagnostics = await readAt(3200)
    expect(diagnostics.exchange).toMatchObject({
      task: EXCHANGE_SNAPSHOT_TASK,
      startedAt: 1000,
      status: 'partial',
      durationMs: 600,
      provider: 'poe.ninja',
      leagues: ['Standard'],
      types: ['Currency', 'Fragments']
    })
    expect(diagnostics.exchange?.results).toHaveLength(2)
    expect(diagnostics.exchange?.results[1]).toMatchObject({ ok: false, error: '429 Too Many Requests' })
    expect(diagnostics.trade).toMatchObject({
      task: TRADE_SNAPSHOT_TASK,
      status: 'skipped',
      skipped: 'trade disabled',
      results: []
    })
    expect(findItem(diagnostics.timeline.exchange, 'Standard', 'Currency')?.buckets.at(-1)).toMatchObject({
      status: 'success',
      attempts: [{ runAt: 1600, ok: true, points: 2, durationMs: 100 }]
    })
    expect(findItem(diagnostics.timeline.exchange, 'Standard', 'Fragments')?.buckets.at(-1)).toMatchObject({
      status: 'failed',
      attempts: [{ runAt: 1600, ok: false, error: '429 Too Many Requests' }]
    })
    expect(diagnostics.timeline.trade).toEqual([])

    await recordSchedulerRun({
      task: EXCHANGE_SNAPSHOT_TASK,
      startedAt: 3000,
      finishedAt: 3200,
      details: {
        provider: 'poe2scout',
        results: [{ league: 'Standard', type: 'Currency', ok: true, points: 3, durationMs: 200 }]
      }
    })

    diagnostics = await readAt(3200)
    expect(diagnostics.exchange).toMatchObject({
      startedAt: 3000,
      finishedAt: 3200,
      status: 'success',
      durationMs: 200,
      provider: 'poe2scout'
    })
    expect(diagnostics.trade?.status).toBe('skipped')
    expect(findItem(diagnostics.timeline.exchange, 'Standard', 'Currency')?.buckets.at(-1)?.attempts.map(entry => entry.runAt)).toEqual([1600, 3200])
  })

  it('derives the interval status from all attempts in that interval', () => {
    const end = BASE + HOUR
    expect(timelineBucketStatus([], end, BASE)).toBe('empty')
    expect(timelineBucketStatus([{ runAt: BASE, ok: false, queued: true }, { runAt: BASE + 1, ok: true, retried: true }], end, BASE + 2)).toBe('success')
    expect(timelineBucketStatus([{ runAt: BASE, ok: false, queued: true }], end, BASE + 1)).toBe('pending')
    expect(timelineBucketStatus([{ runAt: BASE, ok: false, queued: true }], end, end)).toBe('failed')
    expect(timelineBucketStatus([{ runAt: BASE, ok: false, queued: true }, { runAt: BASE + 1, ok: false, queued: false }], end, BASE + 2)).toBe('failed')
  })

  it('groups attempts into one bucket per configured interval', async () => {
    const league = 'Buckets'
    const run = async (at: number, result: Omit<SchedulerRunResult, 'league' | 'type'>) => {
      await recordSchedulerRun({
        task: EXCHANGE_SNAPSHOT_TASK,
        startedAt: at,
        finishedAt: at,
        intervalMinutes: 60,
        details: { results: [{ league, type: 'Currency', ...result }] }
      })
    }
    await run(BASE - 3 * HOUR + 60_000, { ok: true, points: 1, durationMs: 50 })
    await run(BASE - 2 * HOUR + 60_000, { ok: false, queued: true, attempts: 1, error: 'boom' })
    await run(BASE - 2 * HOUR + 120_000, { ok: true, retried: true, attempts: 2, points: 2 })
    await run(BASE - HOUR + 60_000, { ok: false, queued: true, attempts: 1, error: 'expired' })
    await run(BASE + 60_000, { ok: false, queued: true, attempts: 1, error: 'still trying' })
    await run(BASE + 120_000, { ok: true, fresh: true })

    const diagnostics = await readAt(BASE + 5 * 60_000)
    const item = findItem(diagnostics.timeline.exchange, league, 'Currency')
    expect(item?.buckets).toHaveLength(TIMELINE_INTERVAL_COUNT)
    expect(item?.buckets[0]?.start).toBe(BASE - (TIMELINE_INTERVAL_COUNT - 1) * HOUR)
    expect(item?.buckets.at(-1)).toMatchObject({ start: BASE, end: BASE + HOUR })
    expect(item?.buckets.slice(-4).map(bucket => [bucket.status, bucket.attempts.length])).toEqual([
      ['success', 1],
      ['success', 2],
      ['failed', 1],
      ['pending', 1]
    ])
    expect(item?.buckets.at(-5)?.status).toBe('empty')
    expect(item?.buckets.at(-3)?.attempts.map(attempt => attempt.ok)).toEqual([false, true])
  })

  it('uses the configured interval length for bucketing', async () => {
    await recordSchedulerRun({
      task: TRADE_SNAPSHOT_TASK,
      startedAt: BASE + HOUR,
      finishedAt: BASE + HOUR,
      intervalMinutes: 120,
      details: { results: [{ league: 'Trade-Buckets', profileId: 'belt', ok: true }] }
    })
    const diagnostics = await readAt(BASE + HOUR + 60_000)
    const item = findItem(diagnostics.timeline.trade, 'Trade-Buckets', 'belt')
    expect(item?.buckets.at(-1)).toMatchObject({ start: BASE, end: BASE + 2 * HOUR, status: 'success' })
    expect(item?.buckets[0]?.start).toBe(timelineWindowStart(BASE + HOUR, 120))
  })

  it('prunes timeline rows outside the interval window', async () => {
    const league = 'Timeline-Window'
    for (let index = 0; index < TIMELINE_INTERVAL_COUNT + 6; index++) {
      const at = BASE + index * HOUR
      await recordSchedulerRun({
        task: EXCHANGE_SNAPSHOT_TASK,
        startedAt: at,
        finishedAt: at,
        intervalMinutes: 60,
        details: { results: [{ league, type: 'Currency', ok: true, points: index }] }
      })
    }
    const last = BASE + (TIMELINE_INTERVAL_COUNT + 5) * HOUR
    const diagnostics = await readAt(last)
    const item = findItem(diagnostics.timeline.exchange, league, 'Currency')
    expect(item?.buckets.every(bucket => bucket.status === 'success')).toBe(true)
    const older = await readAt(BASE)
    expect(findItem(older.timeline.exchange, league, 'Currency')).toBeUndefined()
  })
})
