import { gggPairSides } from './gggItemSeries'

/** Hours per price window; together with the main pair rule below it reproduces the prices of poe.ninja. */
export const GGG_PRICE_WINDOW_HOURS = 6
/**
 * Turnover in Divine Orbs that makes a price reliable enough to leave out older hours. Measured on two weeks of
 * one league: from here on the newest hour alone predicts the next one best, below it single trades decide.
 */
export const GGG_PRICE_MIN_TURNOVER = 20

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

type PartnerTotals = Map<number, Map<number, { self: number, partner: number }>>

function round(value: number): number {
  return Number(value.toPrecision(4))
}

/** Traded units per item and main currency, summed over the given hours. */
function sumPartners(hours: number[][][], { divine, exalted, chaos }: GggReferenceIndexes): PartnerTotals {
  const totals: PartnerTotals = new Map()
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
  return totals
}

function mainPartner(partners: ReadonlyMap<number, { self: number, partner: number }>): { partner: number, self: number, volume: number } | null {
  let main: { partner: number, self: number, volume: number } | null = null
  for (const [partner, sum] of partners) {
    if (!main || sum.self > main.self) main = { partner, self: sum.self, volume: sum.partner }
  }
  return main
}

/**
 * Prices in Divine Orbs from the stored pair rows of consecutive exchange hours, the way poe.ninja
 * calculates them: per item only the pair with Divine, Exalted or Chaos Orbs in which most units of the
 * item changed hands (not the one with the highest value), volume weighted over the window and converted
 * with the direct Divine rate of the partner over the same hours.
 */
export function calculateGggPrices(hours: number[][][], references: GggReferenceIndexes): Map<number, GggPrice> {
  const { divine, exalted, chaos } = references
  const totals = sumPartners(hours, references)

  const inDivine = new Map<number, number>([[divine, 1]])
  for (const reference of [exalted, chaos]) {
    const direct = totals.get(reference)?.get(divine)
    if (direct) inDivine.set(reference, direct.partner / direct.self)
  }

  const out = new Map<number, GggPrice>()
  for (const [idx, partners] of totals) {
    const main = mainPartner(partners)
    const rate = main ? inDivine.get(main.partner) : undefined
    if (!main || rate === undefined) continue
    const price = inDivine.get(idx) ?? main.volume / main.self * rate
    out.set(idx, { price: round(price), volume: round(main.volume * rate / hours.length) })
  }
  return out
}

function hoursNewestFirst(hours: number[][][], references: GggReferenceIndexes): PartnerTotals[] {
  return hours.map(pairs => sumPartners([pairs], references)).reverse()
}

/** Partner units per 1 item from the newest trades of a pair; in Divine Orbs when `partnerInDivine` is its price. */
function recentRate(newestFirst: PartnerTotals[], idx: number, partner: number, partnerInDivine: number): { rate: number, reliable: boolean } | null {
  let self = 0
  let volume = 0
  for (const hour of newestFirst) {
    const sum = hour.get(idx)?.get(partner)
    if (!sum) continue
    self += sum.self
    volume += sum.partner
    if (volume * partnerInDivine >= GGG_PRICE_MIN_TURNOVER) break
  }
  if (!(self > 0) || !(volume > 0)) return null
  return { rate: volume / self * partnerInDivine, reliable: volume * partnerInDivine >= GGG_PRICE_MIN_TURNOVER }
}

/**
 * Like `calculateGggPrices` (same main pair, same volume), but the price only looks back as far as needed:
 * from the newest hour until `GGG_PRICE_MIN_TURNOVER` Divine Orbs changed hands, at most over all given hours.
 * Items with a lot of trades follow the market without delay, a few odd trades do not move the others.
 * `hours` has to be ordered from the oldest to the newest hour.
 */
export function calculateRecentGggPrices(hours: number[][][], references: GggReferenceIndexes): Map<number, GggPrice> {
  const { divine, exalted, chaos } = references
  const out = calculateGggPrices(hours, references)
  const totals = sumPartners(hours, references)
  const newestFirst = hoursNewestFirst(hours, references)
  const inDivine = new Map<number, number>([[divine, 1]])
  for (const reference of [exalted, chaos]) {
    const recent = recentRate(newestFirst, reference, divine, 1)
    if (recent) inDivine.set(reference, recent.rate)
  }
  for (const [idx, entry] of out) {
    const main = mainPartner(totals.get(idx)!)
    const partnerInDivine = main ? inDivine.get(main.partner) : undefined
    if (!main || partnerInDivine === undefined) continue
    const price = inDivine.get(idx) ?? recentRate(newestFirst, idx, main.partner, partnerInDivine)?.rate
    if (price !== undefined) out.set(idx, { price: round(price), volume: entry.volume })
  }
  return out
}

export interface GggTradeRates {
  /** Main currency the price is calculated from. */
  partner: number
  /** Units of the other main currencies per 1 item, only where enough was traded directly. */
  others: Map<number, number>
}

/** Main pair of every item in `prices` (`calculateRecentGggPrices` of the same hours) and its rates in the other main currencies. */
export function calculateGggTradeRates(hours: number[][][], references: GggReferenceIndexes, prices: ReadonlyMap<number, GggPrice>): Map<number, GggTradeRates> {
  const { divine, exalted, chaos } = references
  const totals = sumPartners(hours, references)
  const newestFirst = hoursNewestFirst(hours, references)
  const out = new Map<number, GggTradeRates>()
  for (const idx of prices.keys()) {
    const main = idx === exalted || idx === chaos ? divine : mainPartner(totals.get(idx) ?? new Map())?.partner
    if (idx === divine || main === undefined) continue
    const others = new Map<number, number>()
    for (const partner of [divine, exalted, chaos]) {
      const partnerInDivine = prices.get(partner)?.price
      if (partner === main || partner === idx || partnerInDivine === undefined) continue
      const recent = recentRate(newestFirst, idx, partner, partnerInDivine)
      if (recent?.reliable) others.set(partner, round(recent.rate / partnerInDivine))
    }
    out.set(idx, { partner: main, others })
  }
  return out
}
