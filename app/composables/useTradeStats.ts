import { buildTradeStatIndex, type TradeStatIndex } from '~~/shared/utils/tradeStats'
import { listTradeStats, type TradeStat } from '~/utils/tradeStatMatch'

interface TradeStatData {
  index: TradeStatIndex
  stats: TradeStat[]
  /** When the list was refreshed (ISO date). */
  updatedAt: string
}

/** Only ever filled in the browser, so nothing is shared between requests. */
const data = shallowRef<TradeStatData | null>(null)

/** GGG's list of searchable mods; large, so it is only loaded when a page needs it. */
export function useTradeStats() {
  const failed = ref(false)

  async function load(): Promise<TradeStatData | null> {
    if (data.value) return data.value
    failed.value = false
    try {
      const { default: file } = await import('~~/shared/data/tradeStats.json')
      data.value ??= { index: buildTradeStatIndex(file), stats: listTradeStats(file), updatedAt: file.updatedAt }
    } catch {
      failed.value = true
    }
    return data.value
  }

  return { data, failed, load }
}
