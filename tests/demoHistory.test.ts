import { describe, expect, it } from 'vitest'
import type { ExchangeApiResponse } from '~~/shared/types/poe'
import {
  DEMO_HISTORY_DAYS,
  buildDemoHistoryResponse,
  buildDemoMoversResponse,
  buildDemoSparkline,
  createDemoModel,
  demoBaseFromExchange,
  demoHistoryWindow
} from '~~/shared/utils/demoHistory'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const NOW = Date.UTC(2026, 11, 17, 10, 30, 0)
const BUCKET = Date.UTC(2026, 11, 17, 10, 0, 0)
const BASE = { rates: { divine: 1, exalted: 0.004, chaos: 0.03 }, volumes: { exalted: 1234 } }

describe('demo history generator', () => {
  it('covers 120 days of hourly points ending at the current bucket', () => {
    const response = buildDemoHistoryResponse({
      league: 'Demo', type: 'Currency', target: 'divine', ids: ['exalted', 'chaos'], base: BASE, seed: 42, now: NOW
    })
    expect(response.snapshotIntervalMinutes).toBe(60)
    expect(response.resolutionMinutes).toBe(60)
    expect(response.snapshotCount).toBe(DEMO_HISTORY_DAYS * 24 + 1)
    expect(response.availableTo).toBe(BUCKET)
    expect(response.availableFrom).toBe(BUCKET - DEMO_HISTORY_DAYS * DAY_MS)
    expect(response.points.exalted).toHaveLength(response.snapshotCount)
    expect(response.volumes.chaos).toHaveLength(response.snapshotCount)
    const exalted = response.points.exalted!.map(p => p.v)
    for (let i = 1; i < exalted.length; i++) {
      expect(Math.abs(exalted[i]! / exalted[i - 1]! - 1)).toBeLessThan(0.2)
    }
  })

  it('anchors the latest point at the base cross-rate and uses base volumes as scale', () => {
    const response = buildDemoHistoryResponse({
      league: 'Demo', type: 'Currency', target: 'exalted', ids: ['divine'], base: BASE, seed: 7, now: NOW, since: BUCKET - HOUR_MS
    })
    expect(response.points.divine!.map(p => p.t)).toEqual([BUCKET - HOUR_MS, BUCKET])
    expect(response.points.divine!.at(-1)!.v).toBeCloseTo(250, 2)
    const exaltedVolumes = buildDemoHistoryResponse({
      league: 'Demo', type: 'Currency', target: 'divine', ids: ['exalted'], base: BASE, seed: 7, now: NOW, since: BUCKET
    }).volumes.exalted!
    expect(exaltedVolumes[0]!.v).toBeGreaterThan(1234 * 0.29)
    expect(exaltedVolumes[0]!.v).toBeLessThan(1234 * 1.01)
  })

  it('builds movers from the demo model at the range start and the newest bucket', () => {
    const movers = buildDemoMoversResponse({ league: 'Demo', type: 'Currency', range: '24h', base: BASE, seed: 9, now: NOW })
    expect(movers.start?.t).toBe(BUCKET - 23 * HOUR_MS)
    expect(movers.end?.t).toBe(BUCKET)
    expect(movers.end?.rates.exalted).toBeCloseTo(0.004, 6)
    const history = buildDemoHistoryResponse({
      league: 'Demo', type: 'Currency', target: 'divine', ids: ['exalted'], base: BASE, seed: 9, now: NOW, since: NOW - DAY_MS
    })
    const first = history.points.exalted![0]!
    expect(first.t).toBe(movers.start!.t)
    expect(first.v).toBeCloseTo(movers.start!.rates.exalted! / movers.start!.rates.divine!, 6)
    expect(buildDemoMoversResponse({ league: 'Demo', type: 'Currency', range: 'all', base: BASE, seed: 9, now: NOW }).start?.t)
      .toBe(BUCKET - DEMO_HISTORY_DAYS * DAY_MS)
  })

  it('compares short demo ranges with the previous hourly point', () => {
    const oneHour = buildDemoMoversResponse({ league: 'Demo', type: 'Currency', range: '1h', base: BASE, seed: 9, now: NOW })
    expect(oneHour.start?.t).toBe(BUCKET - HOUR_MS)
    expect(oneHour.end?.t).toBe(BUCKET)
    const sixHours = buildDemoMoversResponse({ league: 'Demo', type: 'Currency', range: '6h', base: BASE, seed: 9, now: NOW })
    expect(sixHours.start?.t).toBe(BUCKET - 5 * HOUR_MS)
  })

  it('is deterministic per seed and differs between seeds', () => {
    const build = (seed: number) => buildDemoHistoryResponse({
      league: 'Demo', type: 'Currency', target: 'divine', ids: ['made-up-item'], base: BASE, seed, now: NOW, since: BUCKET - 48 * HOUR_MS
    }).points['made-up-item']!.map(p => p.v)
    expect(build(1)).toEqual(build(1))
    expect(build(1)).not.toEqual(build(2))
    expect(build(1).every(v => v > 0)).toBe(true)
  })

  it('keeps the primary currency constant', () => {
    const model = createDemoModel({ ...BASE, primary: 'divine' }, 5, BUCKET)
    expect(model.rateAt('divine', BUCKET - 30 * DAY_MS)).toBe(1)
    expect(model.rateAt('divine', BUCKET)).toBe(1)
  })

  it('returns only meta information for metaOnly requests', () => {
    const response = buildDemoHistoryResponse({
      league: 'Demo', type: 'Currency', target: 'divine', ids: ['exalted'], base: BASE, seed: 1, now: NOW, metaOnly: true
    })
    expect(response.points).toEqual({})
    expect(response.resolutionMinutes).toBeNull()
    expect(response.snapshotCount).toBe(DEMO_HISTORY_DAYS * 24 + 1)
  })

  it('derives base rates from exchange lines and typical currency core rates', () => {
    const exchange = {
      core: { primary: 'divine', rates: { exalted: 250, chaos: 40 }, items: [] },
      lines: [
        { id: 'rune', primaryValue: 0.5, volumePrimaryValue: 12 },
        { id: 'broken', primaryValue: 0 }
      ]
    } as Pick<ExchangeApiResponse, 'core' | 'lines'>
    const base = demoBaseFromExchange(exchange)
    expect(base.primary).toBe('divine')
    expect(base.rates).toEqual({ divine: 1, exalted: 1 / 250, chaos: 1 / 40, rune: 0.5 })
    expect(base.volumes).toEqual({ rune: 12 })
  })

  it('builds a provider-style 7 day sparkline matching the model', () => {
    const model = createDemoModel(BASE, 3, demoHistoryWindow(NOW).to)
    const sparkline = buildDemoSparkline(model, 'exalted', NOW)
    expect(sparkline.data).toHaveLength(8)
    expect(sparkline.data[0]).toBe(0)
    const expected = (model.rateAt('exalted', BUCKET) / model.rateAt('exalted', BUCKET - 7 * DAY_MS) - 1) * 100
    expect(sparkline.totalChange).toBeCloseTo(expected, 3)
  })
})
