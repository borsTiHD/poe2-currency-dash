import { useCopiedItem } from '~/composables/useCopiedItem'
import { useTradeStats } from '~/composables/useTradeStats'
import type { GearSource } from '~/utils/gearStore'
import { readGearWish } from '~/utils/gearWish'
import { editorFromItem, type ItemEditorState } from '~/utils/itemEditor'

/**
 * Search for an entry of the armoury: a wish is one, for an item it is the one the price check would start with.
 * `null` without an entry, while the stat list is loading or when the entry cannot be read.
 */
export function useGearSearch(source: () => GearSource | undefined) {
  const { data: stats, failed, load } = useTradeStats()
  onMounted(() => watch(source, value => value && void load(), { immediate: true }))

  const copied = useCopiedItem(() => {
    const value = source()
    return value?.kind === 'item' ? value.text : undefined
  })
  const search = computed<ItemEditorState | null>(() => {
    const value = source()
    if (value?.kind === 'wish') return stats.value && readGearWish(value.search, stats.value)
    return copied.value && editorFromItem(copied.value.item, copied.value.mods, copied.value.source)
  })
  return { search, loaded: computed(() => stats.value !== null), failed, load }
}
