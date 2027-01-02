import { buildRequirements, isTold, missingToPutOn, requirementRow, unusableInSets, type NeedShortage, type SetUnusableItem } from './gearAttributes'
import type { GearCharacter } from './gearCharacter'
import { JEWELS, weaponSlotOf, type GearPlace, type WeaponSet } from './gearSlots'
import { buildGearStats, compareGearStats, countedGear, gearNeeds, gearStatOf, limitOfDifference, readGearSet, unmetNeeds, usedWeaponSets, type GearNeed, type GearStat, type GearStatComparison, type GearStatList, type GearStats, type ReadGear, type ValueLimit } from './gearStats'
import { gearNotices, type GearNotice, type GearRole, type GearSet } from './gearStore'
import { ITEM_ATTRIBUTES, type ItemAttribute, type ItemRequirement } from './itemText'
import type { Resistance } from './resistanceRules'
import { buildResistances, rowOf } from './resistances'

// What changes when something new comes into its place

/** What counts before and after a change of a set, e.g. of `wearEntry`. */
export interface GearSwap {
  weaponSet: WeaponSet
  before: ReadGear[]
  after: ReadGear[]
  /** What does not count any more; more than one item when the new one needs both hands. */
  gone: ReadGear[]
  added: ReadGear[]
  /** What is worn afterwards and can miss something of it, also weapons of other sets when the item counts with all of them. */
  affected: ReadGear[]
  /** The same change for the other weapon sets that are used, as a skill can change to them at any time. */
  otherSets: Array<{ set: WeaponSet, before: ReadGear[], after: ReadGear[] }>
  /** Only found by the change, so nobody is told again what was there before. */
  notices: GearNotice[]
}

const without = (gear: ReadGear[], others: ReadGear[]) => gear.filter(({ id }) => !others.some(other => other.id === id))

/** `role` = whether items change or the wishes of the slots, which count on their own. */
export function readSwap(before: GearSet, after: GearSet, weaponSet: WeaponSet, list: GearStatList, role: GearRole = 'worn'): GearSwap {
  const [sources, nextSources] = [readGearSet(before, list), readGearSet(after, list)]
  const countedIn = (gear: ReadGear[]) => role === 'wish' ? gear.filter(({ isWish }) => isWish) : countedGear(gear, weaponSet)
  const [old, next] = [countedIn(sources), countedIn(nextSources)]
  const added = without(next, old)
  // A weapon only counts with its own set.
  const isWeapon = added.some(({ place }) => place !== JEWELS && weaponSlotOf(place))
  const known = gearNotices(before).map(notice => JSON.stringify(notice))
  return {
    weaponSet,
    before: old,
    after: next,
    gone: without(old, next),
    added,
    affected: isWeapon ? next : nextSources.filter(({ isWish }) => !isWish),
    otherSets: role === 'wish' || isWeapon
      ? []
      : usedWeaponSets(nextSources).filter(set => set !== weaponSet).map(set => ({ set, before: countedGear(sources, set), after: countedGear(nextSources, set) })),
    notices: role === 'wish' ? [] : gearNotices(after).filter(notice => !known.includes(JSON.stringify(notice)))
  }
}

/** Only the items that change places, or everything that counts at the same time. */
export type GearSwapScope = 'item' | 'gear'

/** Sums of both sides. `item` looks at the one place only, also when another item goes with it. */
export function swapSums(swap: GearSwap, scope: GearSwapScope, place: GearPlace): [GearStats, GearStats] {
  const inPlace = (gear: ReadGear[]) => gear.filter(source => source.place === place)
  return scope === 'gear'
    ? [buildGearStats(swap.before), buildGearStats(swap.after)]
    : [buildGearStats(inPlace(swap.gone)), buildGearStats(inPlace(swap.added))]
}

/** Items of the change whose modifiers nobody knows, so every difference would be made up. */
export function unknownInSwap({ gone, added }: GearSwap): ReadGear[] {
  return [...gone, ...added].filter(({ pasted, search }) => pasted ? pasted.item.unidentified : !search)
}

// Differences of two sums

export interface GearStatDelta {
  /** One per number of the stat. */
  values: number[]
  /** A search only says how much it is at least or at most, and so does the difference. */
  limit?: ValueLimit
}

export interface GearStatChange extends GearStatComparison {
  /** Only one side has it, and it is nothing that could be counted as zero, e.g. a skill or the damage of a weapon. */
  only?: 'before' | 'after'
  /** Missing when it cannot be told, e.g. between two values that are both only limits. */
  delta?: GearStatDelta
}

function changeOf(before?: GearStat, after?: GearStat): Pick<GearStatChange, 'only' | 'delta'> {
  const stat = (after ?? before)!
  const only = before ? after ? undefined : 'before' as const : 'after' as const
  // Everything that is added up is zero without a part; single values like those of a weapon are not.
  if (only && (stat.scope || !stat.values)) return { only }
  const [old, next] = [before, after].map(side => side ? side.values : stat.values!.map(() => 0))
  const limit = limitOfDifference(before?.limit, after?.limit)
  if (!old || !next || old.length !== next.length || limit === 'open') return {}
  return { delta: { values: next.map((value, at) => value - old[at]!), ...(limit ? { limit } : {}) } }
}

/** Everything that is different, and by how much. */
export function gearStatChanges(before: GearStats, after: GearStats): GearStatChange[] {
  return compareGearStats([before, after]).map(({ stat, columns }) => ({ stat, columns, ...changeOf(columns[0], columns[1]) }))
}

/** Direction of a difference that is certain, for values of which more is always better. Modifiers are left open. */
export function deltaSign({ stat, delta }: GearStatChange): number {
  if (!delta || !stat.label || stat.label === 'reload_time') return 0
  const sign = Math.sign(delta.values.every(value => value >= 0) ? Math.max(...delta.values) : delta.values.every(value => value <= 0) ? Math.min(...delta.values) : 0)
  return delta.limit === (sign > 0 ? 'max' : 'min') ? 0 : sign
}

// What to look at before putting it on. Only what is certain: without the values of the character that is what the items
// say, as the page knows neither class nor passive tree.

export type SwapWarning
  /** Not enough for an item afterwards, which was fine before or is new. */
  = { kind: 'unusable', item: SetUnusableItem, isNew: boolean }
  /** The new item is only enough for itself once it is worn. `isMaybe` = it is enough if what it replaces still counts. */
    | { kind: 'putOn', shortages: NeedShortage[], isMaybe: boolean }
  /** Less of an attribute from the gear, while other items need it. */
    | { kind: 'attribute', attribute: ItemAttribute, lost: number, need: GearNeed }
  /** More than any item has needed so far. */
    | { kind: 'need', need: GearNeed }
  /** Not met by whoever looked at the new item when it was copied. */
    | { kind: 'unmet', need: GearNeed }
    | { kind: 'notice', notice: GearNotice }
    | ResistanceDrop

/** A resistance that gets lower and is below its maximum then. */
export interface ResistanceDrop {
  kind: 'resistance'
  resistance: Resistance
  from: number
  to: number
  missing: number
  /** Nobody has told what the passive tree gives, so the game shows other values. */
  isPartial: boolean
  /** Only there when it happens in another weapon set and not in the one that is compared. */
  set?: WeaponSet
}

function resistanceDrops(before: GearStats, after: GearStats, character?: GearCharacter): ResistanceDrop[] {
  const old = buildResistances(before, character)
  return buildResistances(after, character).rows.flatMap((row): ResistanceDrop[] => {
    const was = rowOf(old, row.resistance)
    // A line that sets the value on its own makes both numbers wrong.
    if (row.isFixed || was.isFixed || row.shown >= was.shown || !row.missing) return []
    return [{ kind: 'resistance', resistance: row.resistance, from: was.shown, to: row.shown, missing: row.missing, isPartial: row.rest === undefined }]
  })
}

/** What the values of the character say for certain. */
function needWarnings({ weaponSet, before, after, gone, added, otherSets }: GearSwap, character?: GearCharacter): SwapWarning[] {
  const sets = [{ set: weaponSet, before, after }, ...otherSets]
  const was = sets.map(({ set, before }) => ({ set, report: buildRequirements(before, character) }))
  const isOutBefore = ({ source, set }: SetUnusableItem) => was.some(entry => entry.set === set && entry.report.unusable.some(item => item.source.id === source.id))
  const isNew = ({ source }: SetUnusableItem) => added.some(({ id }) => id === source.id)
  const unusable = unusableInSets(sets.map(({ set, after }) => ({ set, report: buildRequirements(after, character) }))).filter(item => !isOutBefore(item))
  return [
    ...unusable.map(item => ({ kind: 'unusable' as const, item, isNew: isNew(item) })),
    ...added.flatMap((source): SwapWarning[] => {
      const shortages = missingToPutOn(after, source, character, without(before, gone))
      // Nobody knows whether the game still counts what is replaced.
      return shortages.length ? [{ kind: 'putOn', shortages, isMaybe: !missingToPutOn(after, source, character, before).length }] : []
    })
  ]
}

/** `character` = progress, bonuses, level and attributes, which decide about resistances and requirements. */
export function swapWarnings(swap: GearSwap, character?: GearCharacter): SwapWarning[] {
  const { before, after, added, affected, otherSets, notices } = swap
  const [old, next] = [buildGearStats(before), buildGearStats(after)]
  const [needed, needs, affectedNeeds] = [gearNeeds(before), gearNeeds(after), gearNeeds(affected)]
  const given = (sums: GearStats, attribute: ItemAttribute) => gearStatOf(sums, attribute)?.values?.[0] ?? 0
  const reports = [after, ...otherSets.map(set => set.after)].map(gear => buildRequirements(gear, character))
  // Then the items that cannot be used are named, or there is nothing to say.
  const isCertain = (requirement: ItemRequirement) => reports.every(report => ['met', 'missed'].includes(requirementRow(report, requirement).state)) && isTold(character, requirement)
  const attributes = ITEM_ATTRIBUTES.flatMap((attribute): SwapWarning[] => {
    const lost = given(old, attribute) - given(next, attribute)
    const need = affectedNeeds.find(({ requirement }) => requirement === attribute)
    return lost > 0 && need && !isCertain(attribute) ? [{ kind: 'attribute', attribute, lost, need }] : []
  })
  const unmet = unmetNeeds(added).filter(({ requirement }) => !isTold(character, requirement))
  const higher = needs.filter(need => need.value > (needed.find(({ requirement }) => requirement === need.requirement)?.value ?? 0)
    && !isCertain(need.requirement)
    && !unmet.some(({ requirement }) => requirement === need.requirement))
  // Without knowing what an item gives, every drop would be made up.
  const isKnown = !unknownInSwap(swap).length
  const drops = isKnown ? resistanceDrops(old, next, character) : []
  const otherDrops = isKnown
    ? otherSets.flatMap(({ set, before, after }) => resistanceDrops(buildGearStats(before), buildGearStats(after), character)
        .filter(({ resistance }) => !drops.some(drop => drop.resistance === resistance))
        .map(drop => ({ ...drop, set })))
    : []
  return [
    ...notices.map(notice => ({ kind: 'notice' as const, notice })),
    ...needWarnings(swap, character),
    ...drops,
    ...otherDrops,
    ...attributes,
    ...unmet.map(need => ({ kind: 'unmet' as const, need })),
    ...higher.map(need => ({ kind: 'need' as const, need }))
  ]
}

/** Whether level and attributes of the character would tell more than a warning does. */
export const wantsValues = (warnings: SwapWarning[], character?: GearCharacter): boolean => warnings.some(warning =>
  (warning.kind === 'attribute' || warning.kind === 'need' || warning.kind === 'unmet') && !isTold(character, warning.need.requirement))
