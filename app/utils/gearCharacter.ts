import { isRecord } from '~~/shared/utils/values'
import { ITEM_ATTRIBUTES, type ItemAttribute } from './itemText'
import {
  DEFAULT_STAGE,
  RESISTANCE_BONUSES,
  RESISTANCE_STAGES,
  RESISTANCE_TRIALS,
  RESISTANCES,
  TRIAL_REWARDS,
  type Resistance,
  type ResistanceBonusId,
  type ResistanceStageId,
  type ResistanceTrialId,
  type TrialReward
} from './resistanceRules'

/**
 * What the page cannot read from the items of a character. Only what differs from the defaults is stored, and only ids
 * of the rules; an empty one is left out of its set.
 */
export interface GearCharacter {
  /** Where the character is; missing = endgame. */
  stage?: ResistanceStageId
  /** Bonuses the visitor switched on or off; all others follow the progress. */
  bonuses?: Partial<Record<ResistanceBonusId, boolean>>
  /** Reward of each trial in act 4; missing = not done yet. */
  trials?: Partial<Record<ResistanceTrialId, TrialReward>>
  /** Resistance from the passive tree and everything else. Missing is not zero: then nobody has told it yet. */
  rest?: Partial<Record<Resistance, number>>
  /** The same for the maximum, on top of the gear. */
  maximum?: Partial<Record<Resistance, number>>
  level?: number
  /** Attributes from class, passive tree and everything else, without gear and tattoos. Missing is not zero here either. */
  attributes?: Partial<Record<ItemAttribute, number>>
}

/** Far more than a character can have; files can come from anybody. */
export const REST_RANGE = { min: -300, max: 500 } as const
export const MAXIMUM_RANGE = { min: -75, max: 75 } as const
export const LEVEL_RANGE = { min: 1, max: 100 } as const
export const ATTRIBUTE_RANGE = { min: -1000, max: 5000 } as const

/** Known keys whose value can be used; nothing when there are none. */
function pickValues<Key extends string, Value>(value: unknown, keys: readonly Key[], read: (entry: unknown) => Value | undefined): Partial<Record<Key, Value>> | undefined {
  const entries = keys.flatMap((key) => {
    const entry = isRecord(value) && Object.hasOwn(value, key) ? read(value[key]) : undefined
    return entry === undefined ? [] : [[key, entry]]
  })
  return entries.length ? Object.fromEntries(entries) as Partial<Record<Key, Value>> : undefined
}

const readNumber = ({ min, max }: { min: number, max: number }) => (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) || 0 : undefined
const readOne = <Value>(options: readonly Value[]) => (value: unknown) => options.find(option => option === value)

/** Checks every field and leaves out what is empty or the default, so equal characters look the same. */
export function cleanCharacter(value: unknown): GearCharacter | undefined {
  if (!isRecord(value)) return undefined
  const stage = readOne(RESISTANCE_STAGES.map(({ id }) => id))(value.stage)
  const fields: GearCharacter = {
    stage: stage === DEFAULT_STAGE ? undefined : stage,
    bonuses: pickValues(value.bonuses, RESISTANCE_BONUSES.map(({ id }) => id), readOne([true, false])),
    trials: pickValues(value.trials, RESISTANCE_TRIALS.map(({ id }) => id), readOne(TRIAL_REWARDS)),
    rest: pickValues(value.rest, RESISTANCES, readNumber(REST_RANGE)),
    maximum: pickValues(value.maximum, RESISTANCES, entry => readNumber(MAXIMUM_RANGE)(entry) || undefined),
    level: readNumber(LEVEL_RANGE)(value.level),
    attributes: pickValues(value.attributes, ITEM_ATTRIBUTES, readNumber(ATTRIBUTE_RANGE))
  }
  const known = Object.entries(fields).filter(([, field]) => field !== undefined)
  return known.length ? Object.fromEntries(known) : undefined
}

// Progress and bonuses

export const stageOf = (character?: GearCharacter): ResistanceStageId => character?.stage ?? DEFAULT_STAGE
const stageIndex = (stage: ResistanceStageId) => RESISTANCE_STAGES.findIndex(({ id }) => id === stage)
export const penaltyOf = (stage: ResistanceStageId): number => RESISTANCE_STAGES[stageIndex(stage)]!.penalty

/** What is still to come: the next part of the game and the end of it. */
export function laterStages(character?: GearCharacter): ResistanceStageId[] {
  const next = RESISTANCE_STAGES[stageIndex(stageOf(character)) + 1]
  return next ? [...new Set<ResistanceStageId>([next.id, DEFAULT_STAGE])] : []
}

/** Bonuses of the acts behind the character, as long as the visitor says nothing else. */
function isSuggested(id: ResistanceBonusId, stage: ResistanceStageId): boolean {
  const bonus = RESISTANCE_BONUSES.find(entry => entry.id === id)
  return Boolean(bonus?.isUsual && stageIndex(bonus.stage) < stageIndex(stage))
}

export function hasBonus(character: GearCharacter | undefined, id: ResistanceBonusId): boolean {
  return character?.bonuses?.[id] ?? isSuggested(id, stageOf(character))
}

/** Switched back to what the progress suggests it follows the progress again. */
export function withBonus(character: GearCharacter | undefined, id: ResistanceBonusId, isOn: boolean): GearCharacter | undefined {
  const { [id]: _, ...others } = character?.bonuses ?? {}
  return cleanCharacter({ ...character, bonuses: isOn === isSuggested(id, stageOf(character)) ? others : { ...others, [id]: isOn } })
}

/** Permanent bonuses and the tattoos of the trials. */
export function bonusResistances(character?: GearCharacter): Record<Resistance, number> {
  const given: Record<Resistance, number> = { fire: 0, cold: 0, lightning: 0, chaos: 0 }
  for (const { id, gives } of RESISTANCE_BONUSES) {
    if (!hasBonus(character, id)) continue
    for (const [resistance, amount] of Object.entries(gives)) given[resistance as Resistance] += amount
  }
  for (const { id, resistance, amount } of RESISTANCE_TRIALS) {
    if (character?.trials?.[id] === 'resistance') given[resistance] += amount
  }
  return given
}

/** Attribute of the tattoo of a trial, 0 without one. */
export function bonusAttribute(character: GearCharacter | undefined, attribute: ItemAttribute): number {
  return RESISTANCE_TRIALS.reduce((sum, trial) => trial.attribute === attribute && character?.trials?.[trial.id] === 'attribute' ? sum + trial.amount : sum, 0)
}

/** How many of the bonuses above the character has. */
export function countBonuses(character?: GearCharacter): number {
  return RESISTANCE_BONUSES.filter(({ id }) => hasBonus(character, id)).length + Object.keys(character?.trials ?? {}).length
}

/** Resistances the visitor has told the rest of. */
export const knownRest = (character?: GearCharacter): Resistance[] => RESISTANCES.filter(resistance => character?.rest?.[resistance] !== undefined)

/** Attributes the visitor has told the rest of. */
export const knownAttributes = (character?: GearCharacter): ItemAttribute[] => ITEM_ATTRIBUTES.filter(attribute => character?.attributes?.[attribute] !== undefined)

// Undo

function revertValues<Value extends object>(current: Value | undefined, before: Value | undefined, after: Value | undefined): Value | undefined {
  const [now, old, changed] = [current, before, after].map(value => (value ?? {}) as Record<string, unknown>) as [Record<string, unknown>, Record<string, unknown>, Record<string, unknown>]
  return Object.fromEntries([...new Set([...Object.keys(now), ...Object.keys(old)])].map(key => [key, old[key] === changed[key] ? now[key] : old[key]])) as Value
}

/** Takes back what one change did and keeps every value that was changed since. */
export function revertCharacter(current?: GearCharacter, before?: GearCharacter, after?: GearCharacter): GearCharacter | undefined {
  if (before === after) return current
  return cleanCharacter({
    stage: before?.stage === after?.stage ? current?.stage : before?.stage,
    bonuses: revertValues(current?.bonuses, before?.bonuses, after?.bonuses),
    trials: revertValues(current?.trials, before?.trials, after?.trials),
    rest: revertValues(current?.rest, before?.rest, after?.rest),
    maximum: revertValues(current?.maximum, before?.maximum, after?.maximum),
    level: before?.level === after?.level ? current?.level : before?.level,
    attributes: revertValues(current?.attributes, before?.attributes, after?.attributes)
  })
}
