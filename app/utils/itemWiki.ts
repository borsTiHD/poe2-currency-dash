import type { ExchangeType } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE, WIKI_URL } from '~~/shared/types/constants'

/** Items whose page has another title than their name, because the plain name belongs to something else. */
const WIKI_TITLES: Record<string, string> = {
  Simulacrum: 'Simulacrum (map fragment)'
}

/** The wiki has one page for all levels of an uncut gem. */
const UNCUT_GEM_LEVEL = /^(Uncut .+ Gem) \(Level \d+\)$/

/** Page of an item in the wiki, null for tracked items, whose names are chosen by the admin. */
export function itemWikiUrl(type: ExchangeType, name: string | undefined): string | null {
  const itemName = name?.trim()
  if (!itemName || type === TRACKED_ITEMS_TYPE) return null
  const title = WIKI_TITLES[itemName] ?? itemName.replace(UNCUT_GEM_LEVEL, '$1')
  return `${WIKI_URL}/wiki/${encodeURIComponent(title.replaceAll(' ', '_')).replaceAll('\'', '%27')}`
}
