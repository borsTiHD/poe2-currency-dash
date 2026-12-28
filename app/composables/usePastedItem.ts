import { useTradeStats } from '~/composables/useTradeStats'
import type { ItemEditorState } from '~/utils/itemEditor'
import type { PastedItem } from '~/utils/itemPreview'
import { parseItemText } from '~/utils/itemText'
import { matchItemMods } from '~/utils/tradeStatMatch'

/** The item a search was made from, also one from a link; `null` without one or while the stat list is loading. */
export function usePastedItem(state: () => ItemEditorState | null) {
  const { data: stats } = useTradeStats()
  const source = computed(() => state()?.item?.source)
  return computed<(PastedItem & { source: string }) | null>(() => {
    const result = source.value && stats.value ? parseItemText(source.value) : null
    return result?.ok ? { source: source.value!, item: result.item, mods: matchItemMods(result.item, stats.value!.index) } : null
  })
}
