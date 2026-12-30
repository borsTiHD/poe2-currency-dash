import type { GggItemMap } from './gggItems'

/**
 * Item icons of the exchange categories. poe.ninja refuses its pictures on other websites (403 for cross-site
 * requests), so its addresses only tell which icon is meant: the file name is the one of the game in lower case,
 * and the picture comes from the RePoE export.
 */
const POE_NINJA_ICON = /^https:\/\/assets\.poe\.ninja\/poe2\/items\/(?:[^/?#]+\/)*([\w'-]+)\.(?:webp|png)$/i
const ART_PATH = /^2DItems\/([\w/' -]+)$/

/** Name of the icon behind an address of poe.ninja; undefined for every other address. */
export function itemIconName(image: string | null | undefined): string | undefined {
  return image?.match(POE_NINJA_ICON)?.[1]?.toLowerCase()
}

/** Icon name -> path below `Art/2DItems/`, from the items of the GGG Currency Exchange. */
export function buildItemIconArt(map: Pick<GggItemMap, 'items'>): Map<string, string> {
  const out = new Map<string, string>()
  for (const { art } of Object.values(map.items)) {
    const path = art?.match(ART_PATH)?.[1]
    if (path) out.set(path.slice(path.lastIndexOf('/') + 1).toLowerCase(), path)
  }
  return out
}
