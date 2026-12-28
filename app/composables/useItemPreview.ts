import { findItemArt } from '~~/shared/utils/itemArt'
import { useModTiers } from '~/composables/useModTiers'
import type { ItemEditorState } from '~/utils/itemEditor'
import { buildItemPreview, type PastedItem } from '~/utils/itemPreview'
import { tierClassOf } from '~/utils/modTiers'

/** Item of a search like in the game, with its picture. Both load in the browser only. */
export function useItemPreview(state: () => ItemEditorState, pasted: () => PastedItem | undefined) {
  const { table, load, urlOf } = useItemArt()
  const { data: tiers, load: loadTiers } = useModTiers()
  onMounted(() => {
    void load()
    if (tierClassOf(state())) void loadTiers()
  })

  const preview = computed(() => buildItemPreview(state(), pasted(), tiers.value))
  const isEmpty = computed(() => {
    const { name, baseType, itemClass, mods, properties } = preview.value
    return !name && !baseType && !itemClass && !mods.length && !properties.length
  })
  const art = computed(() => {
    const { name, baseType, rarity } = preview.value
    const path = table.value ? findItemArt(table.value, { name, baseType, unique: rarity === 'unique' }) : undefined
    return path ? urlOf(path) : undefined
  })

  return { preview, isEmpty, art }
}
