import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MARKET_EXCHANGE_TYPES, UNIQUE_ITEM_TYPES } from '~~/shared/types/constants'
import { installNitroGlobals } from './helpers/nitro'

const runtime: Record<string, unknown> = { snapshot: { leagues: '', types: 'Currency' }, upstream: {} }
installNitroGlobals(runtime)

const { buildSnapshotBudget, expandSnapshotTypes, resolveSnapshotTypes } = await import('~~/server/utils/snapshotConfig')
const { serverLog } = await import('~~/server/utils/serverLog')

beforeEach(() => {
  runtime.snapshot = { leagues: '', types: 'Currency' }
  runtime.upstream = {}
})

describe('snapshot type presets', () => {
  it('expands presets mixed with single types without duplicates', () => {
    expect(expandSnapshotTypes(['preset:market', 'Breach', 'Runes'])).toEqual(['Currency', 'Fragments', 'Runes', 'Essences', 'SoulCores', 'Breach'])
    expect(expandSnapshotTypes(['preset:basic'])).toEqual(['Currency'])
    expect(expandSnapshotTypes(['PRESET:all-market'])).toEqual(MARKET_EXCHANGE_TYPES)
    expect(expandSnapshotTypes(['preset:uniques'])).toEqual(UNIQUE_ITEM_TYPES)
    expect(expandSnapshotTypes(['preset:all'])).toHaveLength(MARKET_EXCHANGE_TYPES.length + UNIQUE_ITEM_TYPES.length)
  })

  it('skips unknown entries and TrackedItems with a single warning and falls back to Currency', () => {
    const warn = vi.spyOn(serverLog, 'warn').mockImplementation(() => {})
    expect(expandSnapshotTypes(['preset:nope-test', 'TrackedItems', 'Bogus-test'])).toEqual(['Currency'])
    expect(expandSnapshotTypes(['preset:nope-test', 'Runes'])).toEqual(['Runes'])
    expect(warn).toHaveBeenCalledTimes(2)
    expect(String(warn.mock.calls[0]![0])).toContain('preset:market')
    warn.mockRestore()
  })

  it('reads the runtime config', () => {
    runtime.snapshot = { leagues: '', types: ' preset:basic , Runes ' }
    expect(resolveSnapshotTypes()).toEqual(['Currency', 'Runes'])
    runtime.snapshot = { leagues: '', types: ['Essences'] }
    expect(resolveSnapshotTypes()).toEqual(['Essences'])
  })
})

describe('snapshot budget', () => {
  it('estimates requests and run time per interval', () => {
    expect(buildSnapshotBudget({ leagues: [], types: ['Currency'], intervalMinutes: 60 })).toEqual({
      leagueCount: 1,
      leaguesAutomatic: true,
      typeCount: 1,
      gggTypeCount: 0,
      requestsPerRun: 1,
      requestsPerHour: 1,
      minIntervalMs: 5000,
      estimatedRunMs: 0,
      intervalMs: 3_600_000,
      status: 'ok',
      interactive: { requestLimit: 8, windowMinutes: 5, maxWaitSeconds: 30 }
    })
  })

  it('flags tight and exceeding runs', () => {
    const types = expandSnapshotTypes(['preset:all'])
    expect(buildSnapshotBudget({ leagues: ['A', 'B'], types: ['Currency', 'Runes', 'UniqueJewels'], intervalMinutes: 60, gggTypes: ['Currency', 'Runes'] }))
      .toMatchObject({ typeCount: 1, gggTypeCount: 2, requestsPerRun: 2 })
    const tight = buildSnapshotBudget({ leagues: ['A', 'B'], types, intervalMinutes: 5 })
    expect(tight.requestsPerRun).toBe(types.length * 2)
    expect(tight.status).toBe('tight')
    expect(buildSnapshotBudget({ leagues: ['A', 'B', 'C'], types, intervalMinutes: 5 }).status).toBe('exceeds')
    runtime.upstream = { minIntervalMs: 1000, interactiveRequestLimit: 0 }
    const fast = buildSnapshotBudget({ leagues: ['A', 'B', 'C'], types, intervalMinutes: 5 })
    expect(fast).toMatchObject({ status: 'ok', minIntervalMs: 1000, interactive: { requestLimit: 0 } })
  })
})
