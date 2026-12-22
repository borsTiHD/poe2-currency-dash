export const GGG_HOUR_MS = 3_600_000
export const GGG_DAY_MS = 24 * GGG_HOUR_MS

/** Stored pair rows of one hour (epoch ms). */
export interface GggHourRow {
  hour: number
  pairs: number[][]
}

/**
 * One side of a stored pair row, seen from `self`: `volSelf` units of self were traded for `volPartner`
 * units of the partner, at `low`..`high` partner units per 1 self (from the integer order ratios).
 */
export interface GggPairSide {
  self: number
  partner: number
  volSelf: number
  volPartner: number
  low: number | null
  high: number | null
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function ratio(partner: unknown, self: unknown): number | null {
  const p = positive(partner)
  const s = positive(self)
  return p !== null && s !== null ? p / s : null
}

function span(a: number | null, b: number | null): { low: number | null, high: number | null } {
  if (a === null || b === null) return { low: a ?? b, high: a ?? b }
  return { low: Math.min(a, b), high: Math.max(a, b) }
}

/**
 * Both sides of a stored row `[idxA, idxB, volA, volB, lowRatioA, lowRatioB, highRatioA, highRatioB, ...]`;
 * sides without volume on both items (no trade in that hour) are skipped.
 */
export function gggPairSides(row: number[]): GggPairSide[] {
  const [a, b, volA, volB, lowA, lowB, highA, highB] = row
  const va = positive(volA)
  const vb = positive(volB)
  if (a === undefined || b === undefined || va === null || vb === null) return []
  const forA = span(ratio(lowB, lowA), ratio(highB, highA))
  const forB = span(ratio(lowA, lowB), ratio(highA, highB))
  return [
    { self: a, partner: b, volSelf: va, volPartner: vb, ...forA },
    { self: b, partner: a, volSelf: vb, volPartner: va, ...forB }
  ]
}

/**
 * Per partner totals of one item; stored day rows use the tuple form `[partner, volSelf, volPartner, low, high, hours]`.
 * `low`/`high` are the lowest/highest hourly volume weighted rate (partner per 1 self), not the order ratios:
 * single outlier orders (e.g. one Divine sold for one Exalted) would make the order span meaningless.
 */
export interface GggPartnerTotals {
  partner: number
  volSelf: number
  volPartner: number
  low: number | null
  high: number | null
  hours: number
}

export function partnerTotalsToRow(totals: GggPartnerTotals): number[] {
  return [totals.partner, totals.volSelf, totals.volPartner, totals.low ?? 0, totals.high ?? 0, totals.hours]
}

export function partnerTotalsFromRow(row: number[]): GggPartnerTotals | null {
  const [partner, volSelf, volPartner, low, high, hours] = row
  if (partner === undefined || positive(volSelf) === null || positive(volPartner) === null) return null
  return {
    partner,
    volSelf: volSelf as number,
    volPartner: volPartner as number,
    low: positive(low),
    high: positive(high),
    hours: positive(hours) ?? 0
  }
}

export function addPartnerTotals(into: Map<number, GggPartnerTotals>, next: GggPartnerTotals): void {
  const current = into.get(next.partner)
  if (!current) {
    into.set(next.partner, { ...next })
    return
  }
  current.volSelf += next.volSelf
  current.volPartner += next.volPartner
  current.hours += next.hours
  if (next.low !== null) current.low = current.low === null ? next.low : Math.min(current.low, next.low)
  if (next.high !== null) current.high = current.high === null ? next.high : Math.max(current.high, next.high)
}

function sideTotals(side: GggPairSide): GggPartnerTotals {
  const rate = side.volPartner / side.volSelf
  return { partner: side.partner, volSelf: side.volSelf, volPartner: side.volPartner, low: rate, high: rate, hours: 1 }
}

/** Folds the stored pair rows of several hours into per item, per partner totals (the day rollup). */
export function aggregateGggHours(hours: Iterable<number[][]>): Map<number, Map<number, GggPartnerTotals>> {
  const out = new Map<number, Map<number, GggPartnerTotals>>()
  for (const pairs of hours) {
    for (const row of pairs) {
      for (const side of gggPairSides(row)) {
        let partners = out.get(side.self)
        if (!partners) {
          partners = new Map()
          out.set(side.self, partners)
        }
        addPartnerTotals(partners, sideTotals(side))
      }
    }
  }
  return out
}

/** Totals of one item in one hour (all partners), for the hourly series. */
export function itemHourTotals(pairs: number[][], idx: number): GggPartnerTotals[] {
  const out: GggPartnerTotals[] = []
  for (const row of pairs) {
    if (row[0] !== idx && row[1] !== idx) continue
    for (const side of gggPairSides(row)) {
      if (side.self === idx) out.push(sideTotals(side))
    }
  }
  return out
}

export function utcDayStart(ms: number): number {
  return Math.floor(ms / GGG_DAY_MS) * GGG_DAY_MS
}
