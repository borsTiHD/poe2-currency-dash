export const GOLD_FEE_TABLE_VERSION = 1
export const GOLD_FEE_SOURCE_URL = 'https://poe2db.tw/Currency_Exchange'

/** Same rule as `normalizeGggItemName`; kept local so the build script can import this file without path resolution. */
export function normalizeGoldFeeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}

export interface GoldFeeTable {
  version: number
  generatedAt: string
  source: string
  /** Gold fee per unit, keyed by the normalized item name (`normalizeGoldFeeName`). */
  fees: Record<string, number>
}

export interface GoldFeePageEntry {
  name: string
  fee: number
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, '\'')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

/** Entries of the poe2db Currency Exchange page: an item link directly followed by `<span>fee</span>`. */
export function parseGoldFeePage(html: string): GoldFeePageEntry[] {
  const out: GoldFeePageEntry[] = []
  const pattern = /<a [^>]*>([^<]+)<\/a><span>([\d,]+)<\/span>/g
  for (const match of html.matchAll(pattern)) {
    const name = decodeEntities(match[1]!.trim())
    const fee = Number(match[2]!.replace(/,/g, ''))
    if (name && Number.isFinite(fee) && fee > 0) out.push({ name, fee })
  }
  return out
}

/** Builds the stored table; entries of `previous` stay unless the page lists the item again. */
export function buildGoldFeeTable(entries: GoldFeePageEntry[], options: { previous?: GoldFeeTable | null, generatedAt: string, source?: string }): GoldFeeTable {
  const fees: Record<string, number> = { ...(options.previous?.fees ?? {}) }
  for (const entry of entries) fees[normalizeGoldFeeName(entry.name)] = entry.fee
  const sorted = Object.fromEntries(Object.entries(fees).sort(([a], [b]) => a.localeCompare(b)))
  return { version: GOLD_FEE_TABLE_VERSION, generatedAt: options.generatedAt, source: options.source ?? GOLD_FEE_SOURCE_URL, fees: sorted }
}

/** Gold fee per unit of an exchange item, null when unknown. */
export function goldFeePerUnit(name: string | null | undefined, fees: Record<string, number>): number | null {
  if (!name) return null
  return fees[normalizeGoldFeeName(name)] ?? null
}

export interface GoldTradeSide {
  name: string
  amount: number
}

export interface GoldTrade {
  give: GoldTradeSide
  get: GoldTradeSide
}

/** Gold fee of one exchange trade: amount of the received item ("I Want") times its fee per unit; the given item does not matter (checked in the game). */
export function tradeGoldFee(trade: GoldTrade, fees: Record<string, number>): number | null {
  const perUnit = goldFeePerUnit(trade.get.name, fees)
  return perUnit === null ? null : perUnit * trade.get.amount
}

/** Sum of several trades; null without trades or as soon as one trade has no known fee. */
export function sumGoldFees(fees: Array<number | null>): number | null {
  return fees.length ? fees.reduce<number | null>((total, fee) => total === null || fee === null ? null : total + fee, 0) : null
}
