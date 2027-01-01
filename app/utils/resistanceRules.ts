import type { ItemAttribute } from './itemText'

// Rules of the game for resistances: after a patch only this file changes. Sets store the ids, never the values, so a
// correction also reaches what is stored already.

/** Version of the game these rules are for, and the day they were checked. */
export const RESISTANCE_RULES = { version: '1.0', checkedAt: '2027-01-01' } as const

export const RESISTANCES = ['fire', 'cold', 'lightning', 'chaos'] as const
export type Resistance = typeof RESISTANCES[number]
export const ELEMENTAL_RESISTANCES = ['fire', 'cold', 'lightning'] as const satisfies readonly Resistance[]

/** Everybody starts with this maximum, and nothing raises it above the last one. */
export const BASE_MAXIMUM_RESISTANCE = 75
export const HIGHEST_MAXIMUM_RESISTANCE = 90

/**
 * What areas take away from the elemental resistances, by progress; chaos resistance has no penalty. GGG does not list
 * the steps in the patch notes, and the character window does not name them either.
 * Sources: "Elemental Resistance penalty" of Path of Building (github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2,
 * src/Modules/ConfigOptions.lua), area levels from raiddex.com and poe2ref.com (guides on resistances, for 1.0.1).
 */
export const RESISTANCE_STAGES = [
  { id: 'act1', areaLevel: 1, penalty: 0 },
  { id: 'act2', areaLevel: 16, penalty: 10 },
  { id: 'act3', areaLevel: 33, penalty: 20 },
  { id: 'act4', areaLevel: 45, penalty: 30 },
  { id: 'act5', areaLevel: 54, penalty: 40 },
  /** From the end of act 5. */
  { id: 'act6', areaLevel: 60, penalty: 50 },
  { id: 'endgame', areaLevel: 65, penalty: 60 }
] as const
export type ResistanceStageId = typeof RESISTANCE_STAGES[number]['id']
export const DEFAULT_STAGE: ResistanceStageId = 'endgame'

interface ResistanceBonus {
  id: string
  /** As in the game, in every language. */
  name: string
  /** Where it is found. */
  stage: ResistanceStageId
  gives: Partial<Record<Resistance, number>>
  /** Everybody who got past its act has it; others are easily missed and start switched off. */
  isUsual: boolean
}

/**
 * Permanent bonuses; all guides agree on the three of the campaign, several name the one of the endgame.
 * Not here: Sulphite Potion (+10% lightning, act 4). Since 0.4.0 its boss drops a rune instead, and the passive tree of
 * the game does not list it among the bonuses. It only lives on as an old item in databases.
 */
export const RESISTANCE_BONUSES = [
  { id: 'beira', name: 'Beira of the Rotten Pack', stage: 'act1', gives: { cold: 10 }, isUsual: true },
  { id: 'garukhan', name: 'Sisters of Garukhan', stage: 'act2', gives: { lightning: 10 }, isUsual: true },
  { id: 'blackjaw', name: 'Blackjaw', stage: 'act3', gives: { fire: 10 }, isUsual: true },
  { id: 'vorana', name: 'Vorana\'s Boon', stage: 'endgame', gives: { fire: 5, cold: 5, lightning: 5 }, isUsual: false }
] as const satisfies readonly ResistanceBonus[]
export type ResistanceBonusId = typeof RESISTANCE_BONUSES[number]['id']

/** Halls of the Dead in act 4: each trial gives a tattoo with either a resistance or an attribute. Guides say the choice can be changed later. */
export const RESISTANCE_TRIALS = [
  { id: 'fireTrial', resistance: 'fire', attribute: 'strength', amount: 5 },
  { id: 'coldTrial', resistance: 'cold', attribute: 'intelligence', amount: 5 },
  { id: 'lightningTrial', resistance: 'lightning', attribute: 'dexterity', amount: 5 }
] as const satisfies ReadonlyArray<{ id: string, resistance: Resistance, attribute: ItemAttribute, amount: number }>
export const RESISTANCE_TRIALS_NAME = 'Halls of the Dead'
export const RESISTANCE_TRIALS_STAGE: ResistanceStageId = 'act4'
export type ResistanceTrialId = typeof RESISTANCE_TRIALS[number]['id']
export const TRIAL_REWARDS = ['resistance', 'attribute'] as const
export type TrialReward = typeof TRIAL_REWARDS[number]
