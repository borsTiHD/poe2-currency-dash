import { useTradeStats } from '~/composables/useTradeStats'
import type { PastedItem } from '~/utils/itemPreview'
import { parseItemText } from '~/utils/itemText'
import { matchItemMods } from '~/utils/tradeStatMatch'

/** Reads a stored item text with its mods; `null` without one, while the stat list is loading or when it is no item. */
export function useCopiedItem(source: () => string | undefined) {
  const { data: stats } = useTradeStats()
  const text = computed(source)
  return computed<(PastedItem & { source: string }) | null>(() => {
    const result = text.value && stats.value ? parseItemText(text.value) : null
    return result?.ok ? { source: text.value!, item: result.item, mods: matchItemMods(result.item, stats.value!.index) } : null
  })
}
