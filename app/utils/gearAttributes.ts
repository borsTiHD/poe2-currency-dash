import { STAT_SCOPE_SUFFIX } from '~~/shared/utils/tradeStats'
import { bonusAttribute, type GearCharacter } from './gearCharacter'
import { JEWELS, weaponSlotOf, type WeaponSet } from './gearSlots'
import { buildGearStats, classOf, gearStatOf, type GearStatPart, type ReadGear } from './gearStats'
import { needsBothHands } from './itemClasses'
import { ITEM_ATTRIBUTES, ITEM_REQUIREMENTS, type ItemAttribute, type ItemRequirement } from './itemText'
import type { Resistance } from './resistanceRules'
import { matchWithGame, type ResistanceReading, type ResistanceReadings } from './resistances'

// Level and attributes of a character, and whether they are enough for the items. An item that is worn counts with its
// own attributes. Once it is not enough any more, the game treats it as if nobody wore it.

/** `unclear` = a line, a wish or an unreadable item leaves it open, `unknown` = nobody has told the value. */
export type NeedState = 'met' | 'missed' | 'unclear' | 'unknown'
const WORST_FIRST: readonly NeedState[] = ['missed', 'unclear', 'unknown', 'met']
const worstOf = (states: NeedState[]) => WORST_FIRST.find(state => states.includes(state)) ?? 'met'

/** Level or an attribute: what the character has and what the items need. */
export interface RequirementRow {
  requirement: ItemRequirement
  /** As the game shows it, missing while nobody has told it. Items whose needs are not met give nothing. */
  have?: number
  /** Wishes only say how much they give at least. */
  limit?: 'min'
  /** Parts of an attribute; all are 0 for the level. */
  gear: number
  bonus: number
  /** From class, passive tree and everything else. */
  rest?: number
  /** The highest need of all items. */
  need?: number
  state: NeedState
  /** Up to the highest need, 0 as long as it is not certain. */
  missing: number
}

/** A line that changes attributes or requirements by an amount the page cannot tell. */
export interface AttributeNote {
  kind: 'gives' | 'needs'
  attributes: ItemAttribute[]
  part: GearStatPart
}

/** What an item needs and the character does not have. */
export interface NeedShortage {
  requirement: ItemRequirement
  value: number
  have: number
}

/** An item the game treats as if nobody wore it. */
export interface UnusableItem {
  source: ReadGear
  shortages: NeedShortage[]
  /** It would be enough with the attributes of these items, which are out themselves. */
  causes: ReadGear[]
}

export interface RequirementReport {
  rows: RequirementRow[]
  /** Items it is not enough for, which give no attributes therefore. */
  unusable: UnusableItem[]
  notes: AttributeNote[]
}

/** "#% increased Strength", "# to all Attributes per Level", but not "#% increased Damage per 10 Strength". */
const GIVES = /\b(?:to|increased|reduced) (?=(?:all attributes|attributes|strength|dexterity|intelligence)\b(?! requirement))(.*)$/
/** Of the item itself: its text names the requirements that are left. */
const OWN_REQUIREMENTS = /^convert .* requirements? to /
const ALL_REQUIREMENTS = /^equipment (?:and skill gems )?ha(?:s|ve) (?:no|#% (?:increased|reduced)) attribute requirements$/
const WEAPON_REQUIREMENTS: Record<string, { attributes: readonly ItemAttribute[], hands: readonly string[] }> = {
  'ignore strength requirements of main hand weapon': { attributes: ['strength'], hands: ['main'] },
  'strength can satisfy other attribute requirements of melee weapons and melee skills': { attributes: ['dexterity', 'intelligence'], hands: ['main', 'off'] }
}

const clean = (text: string) => text.replace(STAT_SCOPE_SUFFIX, '').toLowerCase()
const handOf = ({ place }: ReadGear) => place === JEWELS ? undefined : weaponSlotOf(place)?.hand

/** Attributes a line changes without saying by how much. */
function changedAttributes(text: string): ItemAttribute[] {
  const given = OWN_REQUIREMENTS.test(text) ? undefined : text.match(GIVES)?.[1]?.replace(/ per .*$/, '')
  if (!given) return []
  return given.includes('attributes') ? [...ITEM_ATTRIBUTES] : ITEM_ATTRIBUTES.filter(attribute => given.includes(attribute))
}

/** What one item or wish does to the attributes. */
interface Share {
  source: ReadGear
  gives: Record<ItemAttribute, { value: number, limit?: 'min' }>
  /** It can give more than the page knows: a search, or an item that cannot be read. */
  isOpen: boolean
  notes: AttributeNote[]
  /** Needs of these items are not what their texts say. */
  changesNeed: Array<{ attributes: readonly ItemAttribute[], hands?: readonly string[] }>
}

function readShare(source: ReadGear): Share {
  const sums = buildGearStats([source])
  const gives = Object.fromEntries(ITEM_ATTRIBUTES.map((attribute) => {
    const stat = gearStatOf(sums, attribute)
    // An upper limit alone says nothing about how much there is.
    const value = stat?.limit === 'max' ? 0 : stat?.values?.[0] ?? 0
    return [attribute, { value, ...(stat?.limit ? { limit: 'min' as const } : {}) }]
  })) as Share['gives']
  const share: Share = {
    source,
    gives,
    isOpen: Boolean(source.search) || sums.gaps.some(gap => gap.kind !== 'lines' || gap.lines.some(line => changedAttributes(line.toLowerCase()).length)),
    notes: [],
    changesNeed: []
  }
  for (const { group, statText, parts } of sums.stats) {
    if (group === 'flask' || !statText) continue
    const text = clean(statText)
    const weapons = Object.hasOwn(WEAPON_REQUIREMENTS, text) ? WEAPON_REQUIREMENTS[text] : undefined
    const needs = weapons ?? (ALL_REQUIREMENTS.test(text) ? { attributes: ITEM_ATTRIBUTES } : undefined)
    if (needs) share.changesNeed.push(needs)
    const attributes = needs ? [...needs.attributes] : changedAttributes(text)
    if (attributes.length) share.notes.push(...parts.map(part => ({ kind: needs ? 'needs' as const : 'gives' as const, attributes, part })))
  }
  return share
}

/** Two weapons that both need two hands: whatever allows that can raise what they need. */
function hasTwoTwoHanded(gear: ReadGear[]): boolean {
  const [main, off] = ['main', 'off'].map(hand => gear.find(source => handOf(source) === hand))
  return Boolean(main && off && needsBothHands(classOf(main), classOf(off)))
}

/** Whether another line decides how much of an attribute an item needs. */
function isNeedOpen(shares: Share[], source: ReadGear, requirement: ItemRequirement): boolean {
  if (requirement === 'level') return false
  const hand = handOf(source)
  return shares.some(({ changesNeed }) => changesNeed.some(({ attributes, hands }) => attributes.includes(requirement) && (!hands || (hand !== undefined && hands.includes(hand)))))
    || (hand !== undefined && hasTwoTwoHanded(shares.map(share => share.source)))
}

const needsOf = ({ pasted }: ReadGear) => pasted?.item.requirements ?? []
const sumOf = (shares: Share[], attribute: ItemAttribute) => shares.reduce((sum, { gives }) => sum + gives[attribute].value, 0)
const haveOf = (shares: Share[], requirement: ItemRequirement, character?: GearCharacter): number | undefined => {
  if (requirement === 'level') return character?.level
  const rest = character?.attributes?.[requirement]
  return rest === undefined ? undefined : sumOf(shares, requirement) + bonusAttribute(character, requirement) + rest
}

function stateOf(shares: Share[], source: ReadGear, { requirement, value }: { requirement: ItemRequirement, value: number }, character?: GearCharacter): NeedState {
  const have = haveOf(shares, requirement, character)
  if (have === undefined) return 'unknown'
  const isMet = have >= value
  if (requirement === 'level') return isMet ? 'met' : 'missed'
  if (isNeedOpen(shares, source, requirement)) return 'unclear'
  if (shares.some(({ notes }) => notes.some(({ kind, attributes }) => kind === 'gives' && attributes.includes(requirement)))) return 'unclear'
  return isMet ? 'met' : shares.some(({ isOpen }) => isOpen) ? 'unclear' : 'missed'
}

/**
 * Starts with everything that counts and takes out what the character cannot use, until nothing changes any more. So
 * two items that carry each other stay, and one that falls takes along what depends on it.
 */
function usableOf(shares: Share[], character?: GearCharacter): Share[] {
  const isUsable = (share: Share, among: Share[]) => needsOf(share.source).every(need => stateOf(among, share.source, need, character) !== 'missed')
  const keepUsable = (current: Share[]): Share[] => {
    const next = current.filter(share => isUsable(share, current))
    return next.length === current.length ? current : keepUsable(next)
  }
  const first = keepUsable(shares)
  // What fell only because of an item that takes attributes away and is out itself.
  return keepUsable(shares.filter(share => first.includes(share) || isUsable(share, [...first, share])))
}

function unusableItem(share: Share, usable: Share[], shares: Share[], character?: GearCharacter): UnusableItem {
  const { source } = share
  const missed = needsOf(source).filter(need => stateOf([...usable, share], source, need, character) === 'missed')
  const others = shares.filter(other => other !== share && !usable.includes(other))
  return {
    source,
    shortages: missed.map(({ requirement, value }) => ({
      requirement,
      value,
      // Like the character window, which leaves the item out, unless the item itself takes too much away.
      have: Math.min(haveOf(usable, requirement, character)!, haveOf([...usable, share], requirement, character)!)
    })),
    causes: others.filter(({ gives }) => missed.some(need => need.requirement !== 'level' && gives[need.requirement].value > 0
      && stateOf(shares, source, need, character) !== 'missed')).map(other => other.source)
  }
}

/** @param counted See `countedGear`; every weapon set has a report of its own. */
export function buildRequirements(counted: ReadGear[], character?: GearCharacter): RequirementReport {
  const shares = counted.map(readShare)
  const usable = usableOf(shares, character)
  const rows = ITEM_REQUIREMENTS.map((requirement): RequirementRow => {
    const needs = counted.flatMap(source => needsOf(source).filter(need => need.requirement === requirement).map(need => ({
      value: need.value,
      // One that is out would count with its own attributes again.
      state: usable.some(share => share.source === source) ? stateOf(usable, source, need, character) : stateOf([...usable, ...shares.filter(share => share.source === source)], source, need, character)
    })))
    const have = haveOf(usable, requirement, character)
    const need = needs.length ? Math.max(...needs.map(({ value }) => value)) : undefined
    // What is out for another reason can have enough of this one.
    const state = worstOf(needs.map(entry => entry.state))
    const missed = needs.filter(entry => entry.state === 'missed').map(({ value }) => value)
    const isLimit = requirement !== 'level' && usable.some(({ gives }) => gives[requirement].limit)
    return {
      requirement,
      ...(have === undefined ? {} : { have }),
      ...(isLimit ? { limit: 'min' } : {}),
      gear: requirement === 'level' ? 0 : sumOf(usable, requirement),
      bonus: requirement === 'level' ? 0 : bonusAttribute(character, requirement),
      ...(requirement === 'level' || character?.attributes?.[requirement] === undefined ? {} : { rest: character.attributes[requirement] }),
      ...(need === undefined ? {} : { need }),
      state,
      missing: missed.length && have !== undefined ? Math.max(0, Math.max(...missed) - have) : 0
    }
  })
  return {
    rows,
    unusable: shares.filter(share => !usable.includes(share)).map(share => unusableItem(share, usable, shares, character)),
    notes: usable.flatMap(({ notes }) => notes)
  }
}

export const requirementRow = ({ rows }: Pick<RequirementReport, 'rows'>, requirement: ItemRequirement): RequirementRow => rows.find(row => row.requirement === requirement)!

/** Whether the visitor has told the level, or the rest of an attribute. */
export const isTold = (character: GearCharacter | undefined, requirement: ItemRequirement): boolean => (requirement === 'level' ? character?.level : character?.attributes?.[requirement]) !== undefined

export interface SetUnusableItem extends UnusableItem {
  set: WeaponSet
  /** It is fine with the set in front and only out with this one; a weapon counts with one set anyway. */
  onlyWith?: WeaponSet
}

/** What cannot be used with the first weapon set, then what is only out with the others. */
export function unusableInSets(sets: Array<{ set: WeaponSet, report: Pick<RequirementReport, 'unusable'> }>): SetUnusableItem[] {
  const ids = new Set(sets[0]?.report.unusable.map(({ source }) => source.id))
  return sets.flatMap(({ set, report }, at) => report.unusable
    .filter(({ source }) => at === 0 || !ids.has(source.id))
    .map(item => ({ ...item, set, ...(at === 0 || handOf(item.source) ? {} : { onlyWith: set }) })))
}

/**
 * What is missing to put an item on that is enough once it is worn: the game asks for it before the item itself counts.
 * @param worn Everything that counts while it is worn, with the item.
 * @param others What counts at the moment of putting it on.
 */
export function missingToPutOn(worn: ReadGear[], source: ReadGear, character?: GearCharacter, others = worn.filter(({ id }) => id !== source.id)): NeedShortage[] {
  const among = usableOf(worn.map(readShare), character)
  if (!among.some(share => share.source === source)) return []
  const before = usableOf(others.map(readShare), character)
  return needsOf(source).flatMap(({ requirement, value }) => {
    const need = { requirement, value }
    if (stateOf(among, source, need, character) !== 'met' || stateOf(before, source, need, character) !== 'missed') return []
    return [{ requirement, value, have: haveOf(before, requirement, character)! }]
  })
}

// Comparing with the game

/** What was typed in so far. */
export interface TypedReadings extends Omit<GameReadings, 'resistances'> {
  resistances?: Partial<Record<Resistance, Partial<ResistanceReading>>>
}

/** What the character window shows; everything is optional. */
export interface GameReadings {
  level?: number
  attributes?: Partial<Record<ItemAttribute, number>>
  resistances?: ResistanceReadings
}

export interface GameMatch {
  character?: GearCharacter
  /** Items the game does not count at the moment, as what was typed in is not enough for them. */
  unusable: ReadGear[]
  /** Of these, the ones that would be enough with their own attributes: the page counts them. */
  carried: ReadGear[]
  /** Attributes of which less is left than every class starts with. */
  low: Array<{ attribute: ItemAttribute, rest: number }>
}

/**
 * The lowest attribute any class starts with (mobalytics.gg/poe-2/guides/attributes). Less than that means that the gear
 * is not the same as in the game, or a typing mistake.
 */
export const LOWEST_START_ATTRIBUTE = 7

/**
 * Keeps what gear and bonuses do not explain, like `matchWithGame`. The character window leaves out items whose needs
 * are not met, and so do the sums here, also for the resistances.
 * @param worn What is worn with the weapon set of the character window, without wishes.
 */
export function matchGame(worn: ReadGear[], character: GearCharacter | undefined, { level, attributes = {}, resistances = {} }: GameReadings): GameMatch {
  const shares = worn.map(readShare)
  const readings = { level, ...attributes }
  const isUnusable = ({ source }: Share) => needsOf(source).some(({ requirement, value }) => {
    const shown = readings[requirement]
    return shown !== undefined && shown < value && !isNeedOpen(shares, source, requirement)
  })
  const unusable = shares.filter(isUnusable).map(({ source }) => source)
  const counted = shares.filter(share => !unusable.includes(share.source))
  const rest = ITEM_ATTRIBUTES.flatMap((attribute) => {
    const shown = attributes[attribute]
    return shown === undefined ? [] : [{ attribute, rest: shown - sumOf(counted, attribute) - bonusAttribute(character, attribute) }]
  })
  const matched = matchWithGame(buildGearStats(counted.map(({ source }) => source)), {
    ...character,
    ...(level === undefined ? {} : { level }),
    attributes: { ...character?.attributes, ...Object.fromEntries(rest.map(entry => [entry.attribute, entry.rest])) }
  }, resistances)
  const still = buildRequirements(worn, matched).unusable.map(({ source }) => source)
  return {
    character: matched,
    unusable,
    carried: unusable.filter(source => !still.includes(source)),
    low: rest.filter(entry => entry.rest < LOWEST_START_ATTRIBUTE)
  }
}
