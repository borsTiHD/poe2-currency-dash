import type { CurrencyPoint } from '~~/shared/types/poe'
import { SNAPSHOT_DAY_MS } from '~~/shared/types/constants'

export function resolveAutoResolutionMinutes(spanMs: number): number | null {
  if (!Number.isFinite(spanMs) || spanMs <= 3.5 * SNAPSHOT_DAY_MS) return null
  if (spanMs <= 45 * SNAPSHOT_DAY_MS) return 4 * 60
  if (spanMs <= 400 * SNAPSHOT_DAY_MS) return 24 * 60
  return 7 * 24 * 60
}

export function aggregateOhlcPoints(
  points: CurrencyPoint[],
  resolutionMinutes: number
): CurrencyPoint[] {
  const stepMs = Math.max(1, Math.floor(resolutionMinutes)) * 60 * 1000
  const out: CurrencyPoint[] = []
  let current: { t: number, o: number, h: number, l: number, v: number, n: number, g: number } | null = null

  const flush = () => {
    if (!current) return
    const calculated = current.g > 0 ? { g: current.g } : {}
    out.push(current.n > 1
      ? { t: current.t, v: current.v, o: current.o, h: current.h, l: current.l, n: current.n, ...calculated }
      : { t: current.t, v: current.v, ...calculated })
  }

  for (const p of points) {
    if (!Number.isFinite(p.t) || !Number.isFinite(p.v) || p.v <= 0) continue
    const bucket = Math.floor(p.t / stepMs) * stepMs
    if (!current || bucket !== current.t) {
      flush()
      current = { t: bucket, o: p.v, h: p.v, l: p.v, v: p.v, n: 1, g: p.g ?? 0 }
      continue
    }
    current.h = Math.max(current.h, p.v)
    current.l = Math.min(current.l, p.v)
    current.v = p.v
    current.n += 1
    current.g += p.g ?? 0
  }

  flush()
  return out
}

export function aggregateAveragePoints(
  points: CurrencyPoint[],
  resolutionMinutes: number
): CurrencyPoint[] {
  const stepMs = Math.max(1, Math.floor(resolutionMinutes)) * 60 * 1000
  const out: CurrencyPoint[] = []
  let bucketStart = -1
  let sum = 0
  let count = 0

  for (const p of points) {
    if (!Number.isFinite(p.t) || !Number.isFinite(p.v) || p.v < 0) continue
    const bucket = Math.floor(p.t / stepMs) * stepMs
    if (bucket !== bucketStart) {
      if (count > 0) out.push({ t: bucketStart, v: sum / count })
      bucketStart = bucket
      sum = 0
      count = 0
    }
    sum += p.v
    count += 1
  }
  if (count > 0) out.push({ t: bucketStart, v: sum / count })
  return out
}
