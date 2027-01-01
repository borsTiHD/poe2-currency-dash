import statFile from '~~/shared/data/tradeStats.json'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import type { GearPlace } from '~/utils/gearSlots'
import { createGearEntry, createGearSet, putEntry, type GearSet } from '~/utils/gearStore'
import { listTradeStats } from '~/utils/tradeStatMatch'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

export const STAT_LIST = { index: buildTradeStatIndex(statFile), stats: listTradeStats(statFile) }

export type PlacedTexts = Partial<Record<Exclude<GearPlace, 'jewels'>, string>> & { jewels?: string[] }
/** Puts items on, by their text. */
export function gearOf({ jewels = [], ...slots }: PlacedTexts, set: GearSet = createGearSet()): GearSet {
  const placed = Object.entries(slots).reduce((current, [place, text]) => putEntry(current, place as GearPlace, createGearEntry(text)), set)
  return jewels.reduce((current, text) => putEntry(current, 'jewels', createGearEntry(text)), placed)
}

/** An item with these lines and nothing else. */
export const uniqueItem = (itemClass: string, ...lines: string[]) =>
  `Item Class: ${itemClass}\nRarity: Unique\nTest Piece\nTest Base\n--------\nItem Level: 80\n--------\n${lines.join('\n')}`

/** A whole character of the copied items, with three weapon sets. */
export const FULL_GEAR = gearOf({
  helmet: EXAMPLE_ITEMS.helmet,
  body: EXAMPLE_ITEMS.chest,
  gloves: EXAMPLE_ITEMS.gloves,
  boots: EXAMPLE_ITEMS.boots,
  belt: GEAR_ITEMS.uniqueBelt,
  amulet: GEAR_ITEMS.anointedAmulet,
  ring1: GEAR_ITEMS.qualityRing,
  ring2: EXAMPLE_ITEMS.ring,
  lifeFlask: GEAR_ITEMS.magicLifeFlask,
  manaFlask: GEAR_ITEMS.uniqueManaFlask,
  charm1: EXAMPLE_ITEMS.charm,
  main1: EXAMPLE_ITEMS.sword,
  main2: TWIN_SWORDS.first,
  off2: TWIN_SWORDS.second,
  main3: GEAR_ITEMS.talisman,
  off3: GEAR_ITEMS.castFocus,
  jewels: [GEAR_ITEMS.corruptedJewel, GEAR_ITEMS.affinityJewel, GEAR_ITEMS.rareJewel]
})
