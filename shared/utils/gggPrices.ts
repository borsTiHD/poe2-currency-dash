import { gggPairSides } from './gggItemSeries'

/** Hours per price window; together with the main pair rule below it reproduces the prices of poe.ninja. */
export const GGG_PRICE_WINDOW_HOURS = 6

export interface GggReferenceIndexes {
  divine: number
  exalted: number
  chaos: number
}

export interface GggPrice {
  /** Price in Divine Orbs per 1 item. */
  price: number
  /** Turnover of the main pair in Divine Orbs, average per hour of the window. */
  volume: number
}

function round(value: number): number {
  return Number(value.toPrecision(4))
}

/**
 * Prices in Divine Orbs from the stored pair rows of consecutive exchange hours, the way poe.ninja
 * calculates them: per item only the pair with Divine, Exalted or Chaos Orbs in which most units of the
 * item changed hands (not the one with the highest value), volume weighted over the window and converted
 * with the direct Divine rate of the partner over the same hours.
 */
export function calculateGggPrices(hours: number[][][], references: GggReferenceIndexes): Map<number, GggPrice> {
  const { divine, exalted, chaos } = references
  const totals = new Map<number, Map<number, { self: number, partner: number }>>()
  for (const pairs of hours) {
    for (const row of pairs) {
      for (const side of gggPairSides(row)) {
        if (side.partner !== divine && side.partner !== exalted && side.partner !== chaos) continue
        let partners = totals.get(side.self)
        if (!partners) {
          partners = new Map()
          totals.set(side.self, partners)
        }
        const sum = partners.get(side.partner)
        if (sum) {
          sum.self += side.volSelf
          sum.partner += side.volPartner
        } else {
          partners.set(side.partner, { self: side.volSelf, partner: side.volPartner })
        }
      }
    }
  }

  const inDivine = new Map<number, number>([[divine, 1]])
  for (const reference of [exalted, chaos]) {
    const direct = totals.get(reference)?.get(divine)
    if (direct) inDivine.set(reference, direct.partner / direct.self)
  }

  const out = new Map<number, GggPrice>()
  for (const [idx, partners] of totals) {
    let main: { partner: number, self: number, volume: number } | null = null
    for (const [partner, sum] of partners) {
      if (!main || sum.self > main.self) main = { partner, self: sum.self, volume: sum.partner }
    }
    const rate = main ? inDivine.get(main.partner) : undefined
    if (!main || rate === undefined) continue
    const price = inDivine.get(idx) ?? main.volume / main.self * rate
    out.set(idx, { price: round(price), volume: round(main.volume * rate / hours.length) })
  }
  return out
}
