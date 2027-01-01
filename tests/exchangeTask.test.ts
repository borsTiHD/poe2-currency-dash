import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExchangeOverviewResponse, SchedulerRunResult } from '~~/shared/types/poe'
import { clearDatabase } from './helpers/database'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const fetchExchange = vi.fn<(league: string, type: string) => Promise<ExchangeOverviewResponse>>()
const fetchCurrentLeagueNames = vi.fn<() => Promise<string[]>>()

vi.mock('~~/server/utils/providers', () => ({
  getExchangeProvider: () => ({ name: 'poe.ninja', fetchExchange }),
  resolveExchangeProviderName: () => 'poe.ninja'
}))
vi.mock('~~/server/utils/providers/poe2scout', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~~/server/utils/providers/poe2scout')>()
  return { ...actual, fetchCurrentLeagueNames: () => fetchCurrentLeagueNames() }
})

const db = useTempDatabase('exchange-task')
const runtime = { snapshot: { leagues: 'Rise', types: 'Currency,Runes,TrackedItems,Bogus', intervalMinutes: 60, retentionDays: 125 }, trade: { enabled: false } }
installNitroGlobals(runtime)

interface TaskResult { result: { skipped?: string, leagues?: string[], retried?: number, results: SchedulerRunResult[] } }
const task = (await import('~~/server/tasks/snapshot/exchange')).default as unknown as { run: (event: { payload?: Record<string, unknown> }) => Promise<TaskResult> }
const { appendSnapshot, readSnapshotMeta, UNRECORDED_SNAPSHOT_GRACE_MS } = await import('~~/server/utils/snapshotStore')
const { currentUpstreamPriority } = await import('~~/server/utils/upstreamFetch')
const { listSchedulerRetries } = await import('~~/server/utils/schedulerRetryQueue')
const { readSchedulerDiagnostics, EXCHANGE_SNAPSHOT_TASK } = await import('~~/server/utils/schedulerDiagnostics')

const { clearLeaguesCache, rememberAutoSnapshotLeague } = await import('~~/server/utils/leagues')

const BASE_TIME = Date.UTC(2026, 11, 17, 10, 5, 0)

function overview(value: number): ExchangeOverviewResponse {
  return {
    core: { items: [], rates: { exalted: 400 }, primary: 'divine' },
    lines: [{ id: 'exalted', primaryValue: value }],
    items: []
  }
}

/** A run in which only Currency gets a snapshot. */
function runWithFailedRunes() {
  fetchExchange.mockImplementation(async (_league, type) => {
    if (type === 'Runes') throw Object.assign(new Error('Upstream down'), { statusCode: 503 })
    return overview(0.0025)
  })
  return task.run({ payload: { scheduledTime: BASE_TIME } })
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(BASE_TIME)
  fetchExchange.mockReset()
  fetchCurrentLeagueNames.mockReset()
  runtime.snapshot.leagues = 'Rise'
  runtime.snapshot.types = 'Currency,Runes,TrackedItems,Bogus'
  clearLeaguesCache()
  rememberAutoSnapshotLeague(null)
  await clearDatabase()
})

afterEach(() => {
  vi.useRealTimers()
})

afterAll(() => db.cleanup())

describe('snapshot:exchange task', () => {
  it('runs upstream fetches with scheduler priority', async () => {
    const priorities: string[] = []
    fetchExchange.mockImplementation(async () => {
      priorities.push(currentUpstreamPriority())
      return overview(0.0025)
    })
    runtime.snapshot.types = 'Currency'
    await task.run({ payload: { scheduledTime: BASE_TIME } })

    expect(priorities).toEqual(['scheduler'])
    expect(currentUpstreamPriority()).toBe('interactive')
  })

  it('removes stale pairs that are no longer recorded, but only with resolved leagues', async () => {
    fetchExchange.mockResolvedValue(overview(0.0025))
    runtime.snapshot.types = 'Currency'
    await appendSnapshot({ t: BASE_TIME - UNRECORDED_SNAPSHOT_GRACE_MS - 3_600_000, league: 'Gone', type: 'Currency', rates: { divine: 1 } })
    await appendSnapshot({ t: BASE_TIME - 3_600_000, league: 'Rise', type: 'Currency', rates: { divine: 1 } })
    runtime.snapshot.leagues = ''
    fetchCurrentLeagueNames.mockRejectedValue(new Error('down'))
    await task.run({ payload: { scheduledTime: BASE_TIME } })
    expect((await readSnapshotMeta('Gone', 'Currency')).count).toBe(1)

    runtime.snapshot.leagues = 'Rise'
    await task.run({ payload: { scheduledTime: BASE_TIME } })
    expect((await readSnapshotMeta('Gone', 'Currency')).count).toBe(0)
  })

  it('snapshots configured leagues x valid types, queues failures and records diagnostics', async () => {
    const { result } = await runWithFailedRunes()

    expect(fetchExchange.mock.calls).toEqual([['Rise', 'Currency'], ['Rise', 'Runes']])
    expect(result.results).toEqual([
      expect.objectContaining({ league: 'Rise', type: 'Currency', ok: true, points: 1 }),
      expect.objectContaining({ league: 'Rise', type: 'Runes', ok: false, error: 'Upstream down', queued: true, attempts: 1 })
    ])
    expect((await readSnapshotMeta('Rise', 'Currency')).count).toBe(1)
    expect((await listSchedulerRetries(EXCHANGE_SNAPSHOT_TASK)).map(item => item.queryKey)).toEqual(['Runes'])

    const diagnostics = await readSchedulerDiagnostics({ intervalMinutes: { exchange: 60, trade: 120 } })
    expect(diagnostics.exchange).toMatchObject({ status: 'partial' })
    const runes = diagnostics.timeline.exchange.find(item => item.queryKey === 'Runes')
    expect(runes?.buckets).toHaveLength(24)
    expect(runes?.buckets.at(-1)).toMatchObject({ status: 'pending', attempts: [{ ok: false, queued: true }] })
  })

  it('processes due retries and clears the queue on success', async () => {
    await runWithFailedRunes()
    fetchExchange.mockReset()
    fetchExchange.mockResolvedValue(overview(0.003))
    const early = await task.run({ payload: { retry: true } })
    expect(early.result.retried).toBe(0)
    expect(fetchExchange).not.toHaveBeenCalled()

    vi.setSystemTime(BASE_TIME + 5 * 60 * 1000)
    const { result } = await task.run({ payload: { retry: true } })
    expect(fetchExchange.mock.calls).toEqual([['Rise', 'Runes']])
    expect(result.results).toEqual([expect.objectContaining({ type: 'Runes', ok: true, retried: true, attempts: 2, queued: false })])
    expect(await listSchedulerRetries(EXCHANGE_SNAPSHOT_TASK)).toEqual([])

    const diagnostics = await readSchedulerDiagnostics({ intervalMinutes: { exchange: 60, trade: 120 } })
    const runes = diagnostics.timeline.exchange.find(item => item.queryKey === 'Runes')
    expect(runes?.buckets.at(-1)).toMatchObject({
      status: 'success',
      attempts: [{ ok: false, queued: true }, { ok: true, retried: true, attempts: 2 }]
    })
  })

  it('skips the startup catch-up when the current interval already has snapshots', async () => {
    fetchExchange.mockResolvedValue(overview(0.003))
    await task.run({ payload: { scheduledTime: BASE_TIME } })
    fetchExchange.mockReset()
    vi.setSystemTime(BASE_TIME + 10 * 60 * 1000)
    const readAttempts = async () => {
      const { timeline } = await readSchedulerDiagnostics({ intervalMinutes: { exchange: 60, trade: 120 } })
      return timeline.exchange.find(item => item.league === 'Rise' && item.queryKey === 'Currency')?.buckets.at(-1)?.attempts
    }
    const before = await readAttempts()
    expect(before?.length).toBeGreaterThan(0)
    const { result } = await task.run({ payload: { startup: true } })
    expect(result.skipped).toBe('snapshots already present for current interval')
    expect(result.results.map(item => [item.type, item.fresh])).toEqual([['Currency', true], ['Runes', true]])
    expect(fetchExchange).not.toHaveBeenCalled()
    expect(await readAttempts()).toEqual(before)

    vi.setSystemTime(BASE_TIME + 60 * 60 * 1000)
    fetchExchange.mockResolvedValue(overview(0.004))
    const next = await task.run({ payload: { startup: true } })
    expect(next.result.skipped).toBeUndefined()
    expect(fetchExchange).toHaveBeenCalledTimes(2)
  })

  it('resolves the current non-hardcore league when none is configured and keeps it while the lookup fails', async () => {
    runtime.snapshot.leagues = ''
    runtime.snapshot.types = ''
    fetchExchange.mockResolvedValue(overview(0.0025))
    fetchCurrentLeagueNames.mockResolvedValueOnce(['HC Rise', 'Rise'])
    const current = await task.run({ payload: {} })
    expect(current.result.leagues).toEqual(['Rise'])
    expect(fetchExchange).toHaveBeenLastCalledWith('Rise', 'Currency')

    fetchCurrentLeagueNames.mockRejectedValueOnce(new Error('poe2scout down'))
    const fallback = await task.run({ payload: {} })
    expect(fallback.result.leagues).toEqual(['Rise'])
  })
})
