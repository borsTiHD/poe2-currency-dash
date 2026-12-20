import goldFeeData from '../data/gggGoldFees.json'
import type { GoldFeeTable, GoldTrade, GoldTradeFee } from './goldFees'
import { goldFeePerUnit, tradeGoldFee } from './goldFees'

const table = goldFeeData as GoldFeeTable

export function goldFeeTableInfo(): { generatedAt: string, source: string, count: number } {
  return { generatedAt: table.generatedAt, source: table.source, count: Object.keys(table.fees).length }
}

/** Gold fee per unit from the committed table (`pnpm ggg:gold-fees`). */
export function knownGoldFeePerUnit(name: string | null | undefined): number | null {
  return goldFeePerUnit(name, table.fees)
}

export function knownTradeGoldFee(trade: GoldTrade): GoldTradeFee {
  return tradeGoldFee(trade, table.fees)
}
