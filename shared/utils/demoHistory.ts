import type { CurrencyPoint, ExchangeApiResponse, ExchangeType, HistoryApiResponse, MoversApiResponse, Sparkline } from '../types/poe'
import { rangeModeToMs, type ChangeRangeMode } from '../types/constants'
import { resolveTypicalCurrencyPrimaryValues } from './typicalCurrencies'

export const DEMO_HISTORY_DAYS = 120
export const DEMO_INTERVAL_MINUTES = 60
export const DEMO_SPARKLINE_DAYS = 7

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const INTERVAL_MS = DEMO_INTERVAL_MINUTES * 60 * 1000

export const DEMO_FALLBACK_RATES: Record<string, number> = {
  divine: 1,
  exalted: 0.0044,
  chaos: 0.032,
  vaal: 0.0044,
  annul: 0.0044,
  mirror: 160000,
  regal: 0.002,
  alch: 0.002,
  aug: 0.001,
  transmute: 0.001,
  chance: 0.0005
}

export interface DemoBase {
  /** Unit of the rates (provider core.primary); stays constant over time. */
  primary?: string
  rates: Record<string, number>
  volumes?: Record<string, number>
}

interface DemoWave {
  amp: number
  periodDays: number
  phase: number
}

interface DemoCurve {
  scale: number
  waves: DemoWave[]
  volumeBase: number
  volumePhase: number
}

export interface DemoModel {
  rateAt: (id: string, t: number) => number
  volumeAt: (id: string, t: number) => number
}

export function demoHash(value: string): number {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function demoRandom(seed: number): () => number {
  let state = seed | 0
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

export function createDemoSeed(): number {
  return Math.floor(Math.random() * 0xFFFFFFFF) >>> 0
}

function fallbackRate(id: string): number {
  return DEMO_FALLBACK_RATES[id] ?? 0.01 * (1 + (demoHash(id) % 10000) / 1000)
}

function curveLogMove(waves: DemoWave[], t: number): number {
  const days = t / DAY_MS
  let logMove = 0
  for (const wave of waves) {
    const fraction = ((days / wave.periodDays) % 1 + 1) % 1
    logMove += wave.amp * Math.sin(2 * Math.PI * fraction + wave.phase)
  }
  return logMove
}

/**
 * Deterministic synthetic price model: every id gets a sum of sine waves on a log
 * scale (seeded by id + seed) and is anchored so the value at `anchorT` equals its
 * base rate. Same base + seed always yields the same curves.
 */
export function createDemoModel(base: DemoBase, seed: number, anchorT: number): DemoModel {
  const curves = new Map<string, DemoCurve>()

  const curveFor = (id: string): DemoCurve => {
    const existing = curves.get(id)
    if (existing) return existing
    const rng = demoRandom((demoHash(id) ^ seed) >>> 0)
    const waves: DemoWave[] = [
      { amp: 0.015 + rng() * 0.025, periodDays: 0.75 + rng() * 1.5, phase: rng() * Math.PI * 2 },
      { amp: 0.02 + rng() * 0.04, periodDays: 5 + rng() * 15, phase: rng() * Math.PI * 2 },
      { amp: 0.03 + rng() * 0.05, periodDays: 30 + rng() * 70, phase: rng() * Math.PI * 2 },
      { amp: 0.02 + rng() * 0.04, periodDays: 90 + rng() * 120, phase: rng() * Math.PI * 2 }
    ]
    const baseRate = isFinitePositive(base.rates[id]) ? base.rates[id] : fallbackRate(id)
    if (id === base.primary) waves.length = 0
    const anchorMultiplier = Math.exp(curveLogMove(waves, anchorT))
    const scale = Number.isFinite(anchorMultiplier) && anchorMultiplier > 0 ? baseRate / anchorMultiplier : baseRate
    const baseVolume = base.volumes?.[id]
    const volumeBase = isFinitePositive(baseVolume) ? baseVolume : 50 * (1 + rng() * 20)
    const curve: DemoCurve = { scale, waves, volumeBase, volumePhase: rng() * Math.PI * 2 }
    curves.set(id, curve)
    return curve
  }

  return {
    rateAt(id, t) {
      const curve = curveFor(id)
      const value = curve.scale * Math.exp(curveLogMove(curve.waves, t))
      return Number.isFinite(value) && value > 0 ? value : curve.scale
    },
    volumeAt(id, t) {
      const curve = curveFor(id)
      const fraction = ((t / DAY_MS / 6) % 1 + 1) % 1
      return curve.volumeBase * (0.65 + 0.35 * Math.sin(2 * Math.PI * fraction + curve.volumePhase))
    }
  }
}

export function demoHistoryWindow(now: number): { from: number, to: number } {
  const to = Math.floor(now / INTERVAL_MS) * INTERVAL_MS
  return { from: to - DEMO_HISTORY_DAYS * DAY_MS, to }
}

/** Base rates (primaryValue per id) and volumes (traded volume, else listing count) from an exchange response. */
export function demoBaseFromExchange(exchange: Pick<ExchangeApiResponse, 'core' | 'lines'>): DemoBase {
  const rates: Record<string, number> = { ...resolveTypicalCurrencyPrimaryValues(exchange.core) }
  const volumes: Record<string, number> = {}
  for (const line of exchange.lines) {
    if (isFinitePositive(line.primaryValue)) rates[line.id] = line.primaryValue
    const volume = isFinitePositive(line.volumePrimaryValue) ? line.volumePrimaryValue : line.listingCount
    if (isFinitePositive(volume)) volumes[line.id] = volume
  }
  return { primary: exchange.core.primary, rates, volumes }
}

function roundValue(value: number): number {
  return Number(value.toPrecision(6))
}

export function buildDemoHistoryResponse(options: {
  league: string
  type: ExchangeType
  target: string
  ids: string[]
  base: DemoBase
  seed: number
  since?: number | null
  metaOnly?: boolean
  now?: number
}): HistoryApiResponse {
  const { from, to } = demoHistoryWindow(options.now ?? Date.now())
  const snapshotCount = Math.round((to - from) / INTERVAL_MS) + 1
  const points: Record<string, CurrencyPoint[]> = {}
  const volumes: Record<string, CurrencyPoint[]> = {}

  if (!options.metaOnly) {
    const model = createDemoModel(options.base, options.seed, to)
    const start = options.since && options.since > from
      ? Math.ceil(options.since / INTERVAL_MS) * INTERVAL_MS
      : from
    const ids = Array.from(new Set(options.ids))
    for (const id of ids) {
      points[id] = []
      volumes[id] = []
    }
    for (let t = start; t <= to; t += INTERVAL_MS) {
      const targetRate = model.rateAt(options.target, t)
      for (const id of ids) {
        points[id]!.push({ t, v: roundValue(model.rateAt(id, t) / targetRate) })
        volumes[id]!.push({ t, v: Number(model.volumeAt(id, t).toPrecision(4)) })
      }
    }
  }

  return {
    league: options.league,
    type: options.type,
    target: options.target,
    points,
    volumes,
    availableFrom: from,
    availableTo: to,
    snapshotCount,
    snapshotIntervalMinutes: DEMO_INTERVAL_MINUTES,
    resolutionMinutes: options.metaOnly ? null : DEMO_INTERVAL_MINUTES
  }
}

/** Demo counterpart of /api/movers: first demo snapshot inside the range (the previous one for short ranges) and the newest one for every base id. */
export function buildDemoMoversResponse(options: {
  league: string
  type: ExchangeType
  range: ChangeRangeMode
  base: DemoBase
  seed: number
  now?: number
}): MoversApiResponse {
  const now = options.now ?? Date.now()
  const { from, to } = demoHistoryWindow(now)
  const rangeMs = rangeModeToMs(options.range)
  const firstInside = rangeMs === null ? from : Math.max(from, Math.ceil((now - rangeMs) / INTERVAL_MS) * INTERVAL_MS)
  const start = firstInside < to ? firstInside : Math.max(from, to - INTERVAL_MS)
  const model = createDemoModel(options.base, options.seed, to)
  const startRates: Record<string, number> = {}
  const endRates: Record<string, number> = {}
  for (const id of Object.keys(options.base.rates)) {
    startRates[id] = roundValue(model.rateAt(id, start))
    endRates[id] = roundValue(model.rateAt(id, to))
  }
  const hasRange = to > start
  return {
    league: options.league,
    type: options.type,
    range: options.range,
    start: hasRange ? { t: start, rates: startRates } : null,
    end: hasRange ? { t: to, rates: endRates } : null,
    unsettled: { start: [], end: [] }
  }
}

/** Provider-style 7 day sparkline (daily percent-change vs. the first point) from the demo model. */
export function buildDemoSparkline(model: DemoModel, id: string, now: number): Sparkline {
  const { to } = demoHistoryWindow(now)
  const values: number[] = []
  for (let day = DEMO_SPARKLINE_DAYS; day >= 0; day--) {
    values.push(model.rateAt(id, to - day * DAY_MS))
  }
  const baseline = values[0]!
  const data = values.map(value => Number((((value / baseline) - 1) * 100).toFixed(4)))
  return { totalChange: data[data.length - 1]!, data }
}
