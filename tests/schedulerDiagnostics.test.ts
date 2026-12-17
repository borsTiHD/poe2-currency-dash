import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  EXCHANGE_SNAPSHOT_TASK,
  TIMELINE_HISTORY_LIMIT,
  TRADE_SNAPSHOT_TASK,
  readSchedulerDiagnostics,
  recordSchedulerRun,
  summarizeSchedulerStatus
} from '~~/server/utils/schedulerDiagnostics'

const tempDir = mkdtempSync(join(tmpdir(), 'poe2-scheduler-diagnostics-'))
const originalDbPath = process.env.NUXT_DATABASE_PATH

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

    let diagnostics = await readSchedulerDiagnostics()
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
    expect(diagnostics.timeline.exchange.find(item => item.queryKey === 'Currency')).toMatchObject({
      league: 'Standard',
      entries: [{ runAt: 1600, ok: true, points: 2, durationMs: 100 }]
    })
    expect(diagnostics.timeline.exchange.find(item => item.queryKey === 'Fragments')?.entries[0]).toMatchObject({
      runAt: 1600,
      ok: false,
      error: '429 Too Many Requests'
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

    diagnostics = await readSchedulerDiagnostics()
    expect(diagnostics.exchange).toMatchObject({
      startedAt: 3000,
      finishedAt: 3200,
      status: 'success',
      durationMs: 200,
      provider: 'poe2scout'
    })
    expect(diagnostics.trade?.status).toBe('skipped')
    expect(diagnostics.timeline.exchange.find(item => item.queryKey === 'Currency')?.entries.map(entry => entry.runAt)).toEqual([1600, 3200])
  })

  it('caps timeline history per scheduler item', async () => {
    for (let index = 0; index < TIMELINE_HISTORY_LIMIT + 6; index++) {
      await recordSchedulerRun({
        task: EXCHANGE_SNAPSHOT_TASK,
        startedAt: 10_000 + index,
        finishedAt: 10_000 + index,
        details: {
          results: [{ league: 'Timeline-Cap', type: 'Currency', ok: true, points: index }]
        }
      })
    }
    const diagnostics = await readSchedulerDiagnostics()
    const item = diagnostics.timeline.exchange.find(entry => entry.league === 'Timeline-Cap' && entry.queryKey === 'Currency')
    expect(item?.entries).toHaveLength(TIMELINE_HISTORY_LIMIT)
    expect(item?.entries.at(-1)?.runAt).toBe(10_000 + TIMELINE_HISTORY_LIMIT + 5)
  })
})
