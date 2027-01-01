import { findItemArt, itemArtSourceUrl, type ItemArtTable } from '~~/shared/utils/itemArt'
import { itemClassOfArt } from '~/utils/itemClasses'
import type { ItemPreview } from '~/utils/itemPreview'

/** Only ever filled in the browser, so nothing is shared between requests. */
const table = shallowRef<ItemArtTable | null>(null)

/** Pictures of items by name; the list is only loaded when something shows them. */
export function useItemArt() {
  const { demoBuild } = useRuntimeConfig().public
  const { baseURL } = useRuntimeConfig().app

  async function load() {
    try {
      table.value ??= (await import('~~/shared/data/itemArt.json')).default
    } catch {
      // Without the list there is a neutral icon.
    }
  }

  /** The demo has no server and lies on the same host as the pictures (GitHub Pages). */
  function urlOf(path: string): string {
    return demoBuild ? itemArtSourceUrl(path) : `${baseURL.replace(/\/$/, '')}/api/item-art?path=${encodeURIComponent(path)}`
  }

  /** Address of the picture of an item; missing while the list is loading or when it does not know the item. */
  function artOf({ name, baseType, rarity }: Pick<ItemPreview, 'name' | 'baseType' | 'rarity'>): string | undefined {
    const path = table.value ? findItemArt(table.value, { name, baseType, unique: rarity === 'unique' }) : undefined
    return path ? urlOf(path) : undefined
  }

  /** Item class of a base type, known after `load`. */
  function classOfBase(baseType: string): string | undefined {
    const path = table.value ? findItemArt(table.value, { baseType, unique: false }) : undefined
    return path && itemClassOfArt(path)
  }

  return { load, artOf, classOfBase }
}
