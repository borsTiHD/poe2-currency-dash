import type { ModTier, ModTierTable } from '~~/shared/utils/modTiers'
import type { GearCharacter } from './gearCharacter'
import { FIXED_SLOTS, weaponSlot, type GearPlace, type WeaponSet } from './gearSlots'
import { buildGearStats, classOf, type ReadGear } from './gearStats'
import { blankWish } from './gearWish'
import { itemClassOf } from './itemClasses'
import { labelRow, withRowLimits, type ItemEditorState, type ItemTotalId } from './itemEditor'
import type { ItemModKind, ParsedItemText } from './itemText'
import { statLadders, tierOfValue, TOTAL_TIER_STATS } from './modTiers'
import { ELEMENTAL_RESISTANCES, type Resistance } from './resistanceRules'
import { buildResistances, type ResistanceRow } from './resistances'

// Where the missing elemental resistances can come from: items that have room for more, and another item.

type Elemental = Exclude<Resistance, 'chaos'>
const ELEMENTS = ELEMENTAL_RESISTANCES as readonly Elemental[]
const TOTALS = { fire: 'fireResistance', cold: 'coldResistance', lightning: 'lightningResistance' } as const satisfies Record<Elemental, ItemTotalId>

/** Suffixes an item can have; resistances are always suffixes. */
const MAX_SUFFIXES: Partial<Record<ParsedItemText['rarity'], number>> = { magic: 1, rare: 3 }
/** A tier counts as low from this many steps below the best one the item can have. */
const LOW_TIER_STEPS = 3
const AFFIX_KINDS = new Set<ItemModKind>(['explicit', 'crafted', 'fractured', 'desecrated'])
/** Mods that change how many suffixes there can be. */
const AFFIX_LIMIT = /(?:Prefix|Suffix) Modifiers? allowed/i

/** Best first; empty when this class never has the resistance as a mod of its own. */
function resistanceTiers(resistance: Elemental, itemClass: string, table: ModTierTable): ModTier[] {
  return statLadders([TOTAL_TIER_STATS[TOTALS[resistance]]!], itemClass, table).find(({ affix }) => affix === 'suffix')?.tiers ?? []
}

/** An item with room for a suffix. */
export interface FreeSuffix {
  source: ReadGear
  count: number
  /** What is missing and not on the item yet, with the best value it can get. */
  options: Array<{ resistance: Elemental, upTo: number }>
}
/** A resistance that could be a lot higher on this item. */
export interface LowTier {
  source: ReadGear
  resistance: Elemental
  /** Without quality, like the tiers. */
  value: number
  tier: number
  bestTier: number
  upTo: number
}
export interface TopUps {
  free: FreeSuffix[]
  low: LowTier[]
  /** Items whose text does not tell prefixes from suffixes. */
  unclear: ReadGear[]
}

const missingElements = (rows: ResistanceRow[]): Elemental[] => ELEMENTS.filter(resistance => rows.some(row => row.resistance === resistance && row.missing > 0 && !row.isFixed))

/** Number of suffixes, or undefined when the text does not say it for certain. */
function countSuffixes({ mods }: ParsedItemText): number | undefined {
  const affixes = mods.filter(({ kind, marked, affix }) => affix || (marked && AFFIX_KINDS.has(kind)))
  if (!affixes.length || affixes.some(({ affix }) => !affix) || mods.some(({ lines }) => lines.some(line => AFFIX_LIMIT.test(line)))) return undefined
  return affixes.filter(({ affix }) => affix === 'suffix').length
}

/** Only worn items that can still be changed, and only for elements that are missing. */
export function findTopUps(counted: ReadGear[], rows: ResistanceRow[], table: ModTierTable): TopUps {
  const result: TopUps = { free: [], low: [], unclear: [] }
  const missing = missingElements(rows)
  for (const source of counted) {
    const { pasted, isWish } = source
    const limit = pasted && MAX_SUFFIXES[pasted.item.rarity]
    if (!pasted || isWish || !limit || pasted.item.corrupted || pasted.item.unmodifiable || pasted.item.unidentified) continue
    const { itemClass, itemLevel } = pasted.item
    const possible = missing.flatMap((resistance) => {
      const tiers = resistanceTiers(resistance, itemClass, table)
      const best = itemLevel === undefined ? -1 : tiers.findIndex(([level]) => level <= itemLevel)
      const mod = pasted.mods.matched.find(({ kind, ids }) => AFFIX_KINDS.has(kind) && ids.some(id => id.endsWith(`.${TOTAL_TIER_STATS[TOTALS[resistance]]}`)))
      return tiers.length ? [{ resistance, tiers, best, mod }] : []
    })
    if (!possible.length) continue

    const suffixes = countSuffixes(pasted.item)
    if (suffixes === undefined || itemLevel === undefined) {
      result.unclear.push(source)
      continue
    }
    const options = possible.flatMap(({ resistance, tiers, best, mod }) => mod || best < 0 ? [] : [{ resistance, upTo: tiers[best]![2] }])
    if (suffixes < limit && options.length) result.free.push({ source, count: limit - suffixes, options })
    for (const { resistance, tiers, best, mod } of possible) {
      // A fractured mod stays as it is.
      if (!mod || mod.kind === 'fractured' || best < 0) continue
      const value = mod.baseValue ?? mod.value
      const tier = tierOfValue(value, [{ affix: 'suffix', tiers }], mod.tier)
      if (tier !== undefined && tier - (best + 1) >= LOW_TIER_STEPS) result.low.push({ source, resistance, value: value!, tier, bestTier: best + 1, upTo: tiers[best]![2] })
    }
  }
  return result
}

/** What an item has to bring so that every element reaches the maximum. */
export interface Replacement {
  place: GearPlace
  /** What is there now and would go. */
  current?: ReadGear
  /** Empty when the maximum is reached without the item, too. */
  needs: Partial<Record<Elemental, number>>
  /** One value is higher than a single modifier of this item class can be. */
  isMuch: boolean
  /** Ready for GGG Trade; `null` without anything to ask for. */
  search: ItemEditorState | null
}

function replaceClass(place: GearPlace, counted: ReadGear[]): string {
  const current = counted.find(source => source.place === place)
  return itemClassOf(blankWish(place, current && classOf(current)).category) ?? ''
}

/** Slots whose items can have resistances. Without an item a hand does not say which class belongs there. */
export function replaceablePlaces(counted: ReadGear[], weaponSet: WeaponSet, table: ModTierTable): GearPlace[] {
  return [...FIXED_SLOTS, weaponSlot('main', weaponSet), weaponSlot('off', weaponSet)]
    .filter(place => resistanceTiers('fire', replaceClass(place, counted), table).length > 0)
}

export function replacementFor(place: GearPlace, counted: ReadGear[], character: GearCharacter | undefined, table: ModTierTable): Replacement {
  const current = counted.find(source => source.place === place)
  const itemClass = replaceClass(place, counted)
  const { rows } = buildResistances(buildGearStats(counted.filter(source => source !== current)), character)
  const needs = Object.fromEntries(missingElements(rows).map(resistance => [resistance, Math.ceil(rows.find(row => row.resistance === resistance)!.missing)])) as Replacement['needs']
  const wanted = ELEMENTS.flatMap(resistance => needs[resistance] ? [{ resistance, need: needs[resistance] }] : [])
  return {
    place,
    current,
    needs,
    isMuch: wanted.some(({ resistance, need }) => need > (resistanceTiers(resistance, itemClass, table)[0]?.[2] ?? 0)),
    search: wanted.length
      ? { ...blankWish(place, itemClass), rows: wanted.map(({ resistance, need }) => withRowLimits(labelRow('total', TOTALS[resistance]), need, undefined, 100)) }
      : null
  }
}
