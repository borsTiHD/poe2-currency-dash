import { itemArtSourceUrl, type ItemArtTable } from '~~/shared/utils/itemArt'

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

  return { table, load, urlOf }
}
