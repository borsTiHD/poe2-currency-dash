import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  EXCHANGE_SNAPSHOT_TASK,
  readSchedulerDiagnostics
} from '~~/server/utils/schedulerDiagnostics'
import {
  computeRetryDelayMs,
  enqueueSchedulerRetry,
  listSchedulerRetries,
  readDueSchedulerRetries,
  removeSchedulerRetry,
  rescheduleSchedulerRetry
} from '~~/server/utils/schedulerRetryQueue'
import { LIMIT_DEFAULTS } from '~~/server/utils/limits'
import { installNitroGlobals } from './helpers/nitro'

installNitroGlobals({})

const tempDir = mkdtempSync(join(tmpdir(), 'poe2-scheduler-retry-'))
const originalDbPath = process.env.NUXT_DATABASE_PATH

beforeAll(() => {
  process.env.NUXT_DATABASE_PATH = join(tempDir, 'snapshots.sqlite')
})

afterAll(() => {
  if (originalDbPath === undefined) Reflect.deleteProperty(process.env, 'NUXT_DATABASE_PATH')
  else process.env.NUXT_DATABASE_PATH = originalDbPath
  rmSync(tempDir, { recursive: true, force: true })
})

describe('scheduler retry queue', () => {
  it('computes retry delays from explicit rate-limit timeouts, 429s and backoff', () => {
    expect(computeRetryDelayMs(1, { retryAfterMs: 12_345 })).toBe(12_345)
    expect(computeRetryDelayMs(1, { statusCode: 429 })).toBe(60_000)
    expect(computeRetryDelayMs(2, { statusCode: 500 })).toBe(30_000)
    expect(computeRetryDelayMs(3, { retryAfterMs: 0 })).toBe(60_000)
  })

  it('dedupes queued failures, respects the interval deadline and reschedules with attempts', async () => {
    const task = 'test:exchange'
    const league = 'Standard'
    const now = 10_000
    const expiresAt = 10 * 60_000

    const first = await enqueueSchedulerRetry({
      task,
      league,
      queryKey: 'Fragments',
      error: { statusCode: 429 },
      errorMessage: 'rate limited',
      expiresAt,
      now
    })
    expect(first).toMatchObject({ queued: true, attempts: 1, nextRetryAt: now + 60_000 })

    const duplicate = await enqueueSchedulerRetry({
      task,
      league,
      queryKey: 'Fragments',
      error: new Error('timeout'),
      errorMessage: 'timeout',
      expiresAt,
      now: now + 1000
    })
    expect(duplicate).toMatchObject({ queued: true, attempts: 2, nextRetryAt: now + 1000 + 30_000 })

    const notDue = await readDueSchedulerRetries(task, now + 2000)
    expect(notDue).toEqual([])
    const due = await readDueSchedulerRetries(task, now + 1000 + 30_000)
    expect(due).toHaveLength(1)
    expect(due[0]).toMatchObject({
      league,
      queryKey: 'Fragments',
      attempts: 2,
      firstFailedAt: now,
      lastError: 'timeout'
    })

    const rescheduled = await rescheduleSchedulerRetry(due[0]!, new Error('still down'), 'still down', due[0]!.nextRetryAt)
    expect(rescheduled).toMatchObject({ queued: true, attempts: 3, nextRetryAt: due[0]!.nextRetryAt + 60_000 })
    const listed = await listSchedulerRetries(task, due[0]!.nextRetryAt)
    expect(listed[0]?.attempts).toBe(3)

    const finalAttempt = await rescheduleSchedulerRetry(
      { ...listed[0]!, attempts: LIMIT_DEFAULTS.scheduler.retryMaxAttempts - 1 },
      new Error('still down'),
      'still down',
      due[0]!.nextRetryAt + 60_000
    )
    expect(finalAttempt.queued).toBe(false)
    expect(await listSchedulerRetries(task, due[0]!.nextRetryAt + 60_000)).toEqual([])
  })

  it('does not queue failures that cannot be retried before the interval ends and clears expired rows', async () => {
    const task = 'test:deadline'
    const now = 1000
    const result = await enqueueSchedulerRetry({
      task,
      league: 'Standard',
      queryKey: 'Currency',
      error: { retryAfterMs: 120_000 },
      errorMessage: 'rate limited',
      expiresAt: now + 60_000,
      now
    })
    expect(result.queued).toBe(false)
    expect(result.nextRetryAt).toBeNull()
    expect(await listSchedulerRetries(task, now)).toEqual([])

    await enqueueSchedulerRetry({
      task,
      league: 'Standard',
      queryKey: 'Currency',
      error: new Error('slow'),
      errorMessage: 'slow',
      expiresAt: now + 120_000,
      now
    })
    expect(await listSchedulerRetries(task, now)).toHaveLength(1)
    expect(await listSchedulerRetries(task, now + 120_000)).toEqual([])
  })

  it('removes queued entries after success and exposes pending retries in diagnostics', async () => {
    const task = EXCHANGE_SNAPSHOT_TASK
    const now = Date.now()
    await enqueueSchedulerRetry({
      task,
      league: 'Standard',
      queryKey: 'Fragments',
      error: new Error('temporary'),
      errorMessage: 'temporary',
      expiresAt: now + 60_000,
      now
    })
    let diagnostics = await readSchedulerDiagnostics({ intervalMinutes: { exchange: 60, trade: 120 } })
    expect(diagnostics.retryQueue.exchange).toHaveLength(1)
    expect(diagnostics.retryQueue.trade).toEqual([])
    expect(diagnostics.retryQueue.exchange[0]).toMatchObject({ queryKey: 'Fragments', league: 'Standard' })

    await removeSchedulerRetry(task, 'Standard', 'Fragments')
    diagnostics = await readSchedulerDiagnostics({ intervalMinutes: { exchange: 60, trade: 120 } })
    expect(diagnostics.retryQueue.exchange).toEqual([])
  })
})
