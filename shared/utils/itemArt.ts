/** Pictures of items: path below `Art/2DItems/` without file extension, by the English name of the item. */
export interface ItemArtTable {
  bases: Record<string, string>
  uniques: Record<string, string>
}

/** The parts of the RePoE exports (`base_items`, `uniques`) used here. */
export interface RepoeArtItem {
  name?: string
  item_class?: string
  release_state?: string
  is_alternate_art?: boolean
  visual_identity?: { dds_file?: string } | null
}

export const ITEM_ART_SOURCE_URL = 'https://repoe-fork.github.io/poe2'

/** RePoE item classes of everything GGG Trade sells by item class. */
const ART_CLASSES = new Set([
  'Claw', 'Dagger', 'One Hand Sword', 'One Hand Axe', 'One Hand Mace', 'Spear', 'Flail', 'Two Hand Sword', 'Two Hand Axe', 'Two Hand Mace',
  'Warstaff', 'Talisman', 'Bow', 'Crossbow', 'Wand', 'Sceptre', 'Staff', 'FishingRod', 'TrapTool',
  'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Quiver', 'Shield', 'TowerShield', 'Targe', 'CrestShield', 'Focus', 'Buckler',
  'Amulet', 'Belt', 'Ring', 'Jewel', 'LifeFlask', 'ManaFlask', 'UtilityFlask', 'Map', 'TowerAugmentation', 'Relic'
])
const ART_FILE = /^Art\/2DItems\/([\w/' -]+)\.dds$/

function artPath(item: RepoeArtItem): string | undefined {
  return item.visual_identity?.dds_file?.match(ART_FILE)?.[1]
}

const sorted = (record: Record<string, string>) => Object.fromEntries(Object.entries(record).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))

export function buildItemArt(baseItems: Record<string, RepoeArtItem>, uniqueItems: Record<string, RepoeArtItem>): ItemArtTable {
  const bases: Record<string, string> = {}
  for (const item of Object.values(baseItems)) {
    const path = artPath(item)
    if (!path || !item.name || item.name.startsWith('[') || item.release_state === 'unreleased' || !ART_CLASSES.has(item.item_class ?? '')) continue
    // Old event items share the name of a base type, but not its picture.
    if (!bases[item.name] || (path.includes('/Basetypes/') && !bases[item.name]!.includes('/Basetypes/'))) bases[item.name] = path
  }
  const uniques: Record<string, string> = {}
  for (const item of Object.values(uniqueItems)) {
    const path = artPath(item)
    if (path && item.name && !item.is_alternate_art) uniques[item.name] ??= path
  }
  return { bases: sorted(bases), uniques: sorted(uniques) }
}

export function findItemArt(table: ItemArtTable, item: { name?: string, baseType?: string, unique: boolean }): string | undefined {
  const read = (record: Record<string, string>, key = '') => Object.hasOwn(record, key) ? record[key] : undefined
  return (item.unique ? read(table.uniques, item.name) : undefined) ?? read(table.bases, item.baseType)
}

export function itemArtSourceUrl(path: string): string {
  return `${ITEM_ART_SOURCE_URL}/Art/2DItems/${path.split('/').map(encodeURIComponent).join('/')}.webp`
}
