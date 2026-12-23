import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { appendSnapshot } from '~~/server/utils/snapshotStore'
import { useDb } from '~~/server/utils/db'
import { coversWeek, resetWeekCoverageForTests, resolveWeekCoverage } from '~~/server/utils/weekCoverage'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const HOUR_MS = 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 20, 10, 30, 0)
const db = useTempDatabase('week-coverage')
installNitroGlobals({ snapshot: { intervalMinutes: 60, retentionDays: 125 } })

/** Ascending times, given as hours before now. */
const hoursAgo = (...hours: number[]) => hours.map(hour => NOW - hour * HOUR_MS)
const hourly = Array.from({ length: 168 }, (_, index) => 167.5 - index)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  resetWeekCoverageForTests()
})

afterAll(() => {
  vi.useRealTimers()
  db.cleanup()
})

describe('coversWeek', () => {
  it('accepts a full week and gaps up to a day', () => {
    expect(coversWeek(hoursAgo(...hourly), NOW, 60)).toBe(true)
    expect(coversWeek(hoursAgo(165, 141, 117, 93, 69, 45, 21, 1), NOW, 60)).toBe(true)
  })

  it('rejects longer gaps, a late start, old data and no data', () => {
    expect(coversWeek(hoursAgo(...hourly.filter(hour => hour < 80 || hour > 105)), NOW, 60)).toBe(false)
    expect(coversWeek(hoursAgo(...hourly.filter(hour => hour < 160)), NOW, 60)).toBe(false)
    expect(coversWeek(hoursAgo(...hourly.filter(hour => hour > 7)), NOW, 60)).toBe(false)
    expect(coversWeek([], NOW, 60)).toBe(false)
  })

  it('allows two intervals at both ends for long snapshot intervals', () => {
    const times = hoursAgo(158, 146, 134, 122, 110, 98, 86, 74, 62, 50, 38, 26, 14)
    expect(coversWeek(times, NOW, 60)).toBe(false)
    expect(coversWeek(times, NOW, 12 * 60)).toBe(true)
  })
})

describe('resolveWeekCoverage', () => {
  it('lists the covered categories per league, calculated snapshots included, and caches them', async () => {
    const { db: database, tables } = await useDb()
    const rows = hourly.map(hour => ({ league: 'Rise', type: 'Currency', t: NOW - hour * HOUR_MS, rates: { divine: 1 }, source: hour > 60 ? 'ggg' as const : null }))
    await database.insert(tables.snapshots).values(rows)
    await appendSnapshot({ t: NOW, league: 'Rise', type: 'Runes', rates: { rune: 1 } })

    const covered = { Rise: ['Currency'], Standard: [] }
    expect(await resolveWeekCoverage(['Rise', 'Standard'], ['Currency', 'Runes'])).toEqual(covered)
    await database.delete(tables.snapshots)
    expect(await resolveWeekCoverage(['Rise', 'Standard'], ['Currency', 'Runes'])).toEqual(covered)
    vi.setSystemTime(NOW + 6 * 60_000)
    expect(await resolveWeekCoverage(['Rise', 'Standard'], ['Currency', 'Runes'])).toEqual({ Rise: [], Standard: [] })
  })

  it('is empty while the recorded league is unknown', async () => {
    expect(await resolveWeekCoverage(null, ['Currency'])).toEqual({})
  })
})
