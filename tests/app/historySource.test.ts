import { describe, expect, it } from 'vitest'
import { describeHistorySource } from '~/utils/historySource'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const now = Date.UTC(2026, 11, 18, 12)

describe('describeHistorySource', () => {
  it('reports the provider trend as external', () => {
    const info = describeHistorySource({ range: '7d', demo: false, external: true, snapshotCount: 0, now })
    expect(info).toEqual({ kind: 'external', hasSnapshots: false, coverageFrom: undefined, partialCoverage: false })
  })

  it('treats 7d from own snapshots like every other range', () => {
    const info = describeHistorySource({ range: '7d', demo: false, external: false, snapshotCount: 30, availableFrom: now - 3 * DAY, now })
    expect(info).toEqual({ kind: 'snapshots', hasSnapshots: true, coverageFrom: now - 3 * DAY, partialCoverage: true })
    expect(describeHistorySource({ range: '7d', demo: true, external: false, snapshotCount: 2880, now }).kind).toBe('demo')
  })

  it('reports own snapshots with coverage start for snapshot ranges', () => {
    const availableFrom = now - 40 * DAY
    const info = describeHistorySource({ range: '30d', demo: false, external: false, snapshotCount: 900, availableFrom, now })
    expect(info).toEqual({ kind: 'snapshots', hasSnapshots: true, coverageFrom: availableFrom, partialCoverage: false })
  })

  it('flags partial coverage when snapshots start after the range start', () => {
    const info = describeHistorySource({ range: '90d', demo: false, external: false, snapshotCount: 200, availableFrom: now - 10 * DAY, now })
    expect(info.partialCoverage).toBe(true)
  })

  it('tolerates one snapshot interval at the range start', () => {
    const info = describeHistorySource({
      range: '24h',
      demo: false,
      external: false,
      snapshotCount: 24,
      availableFrom: now - DAY + 30 * 60 * 1000,
      intervalMinutes: 60,
      now
    })
    expect(info.partialCoverage).toBe(false)
  })

  it('never flags partial coverage for the all range', () => {
    const info = describeHistorySource({ range: 'all', demo: false, external: false, snapshotCount: 5, availableFrom: now - HOUR, now })
    expect(info.partialCoverage).toBe(false)
  })

  it('uses the demo kind for snapshot ranges in demo mode', () => {
    const info = describeHistorySource({ range: '3d', demo: true, external: false, snapshotCount: 2880, availableFrom: now - 120 * DAY, now })
    expect(info.kind).toBe('demo')
  })

  it('ignores the coverage start without enough snapshots', () => {
    const info = describeHistorySource({ range: '24h', demo: false, external: false, snapshotCount: 1, availableFrom: now - HOUR, now })
    expect(info.coverageFrom).toBeUndefined()
    expect(info.partialCoverage).toBe(false)
  })
})
