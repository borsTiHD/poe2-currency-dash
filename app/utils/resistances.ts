import { STAT_SCOPE_SUFFIX } from '~~/shared/utils/tradeStats'
import { bonusResistances, cleanCharacter, laterStages, penaltyOf, stageOf, type GearCharacter } from './gearCharacter'
import { gearStatOf, limitOfDifference, type GearStat, type GearStatPart, type GearStats, type ValueLimit } from './gearStats'
import { BASE_MAXIMUM_RESISTANCE, ELEMENTAL_RESISTANCES, HIGHEST_MAXIMUM_RESISTANCE, RESISTANCES, type Resistance, type ResistanceStageId } from './resistanceRules'

// Resistances of a character: what the gear gives, plus bonuses and the rest the visitor has told, minus the penalty.

export interface ResistanceRow {
  resistance: Resistance
  gear: number
  bonus: number
  /** From the passive tree and everything else; missing while nobody has told it. */
  rest?: number
  /** What the area takes away, never negative. */
  penalty: number
  /** Without the maximum, like the number in brackets in the game. */
  total: number
  maximum: number
  /** What counts: the total, but never more than the maximum. */
  shown: number
  /** Up to the maximum, 0 when it is reached. */
  missing: number
  /** Wishes only say how much they give at least. */
  limit?: 'min'
  maximumLimit?: 'min'
  /** How certain `missing` is; `open` = not at all. */
  missingLimit?: ValueLimit | 'open'
  /** Lines that save it from the penalty. */
  freeOfPenalty: GearStatPart[]
  /** A line sets the value on its own, see the notes: the row does not hold then. */
  isFixed: boolean
}

/** A line about the own resistances that is not part of the rows. */
export interface ResistanceNote {
  /**
   * `fixed` = sets the value whatever else there is, `condition` = depends on something, `radius` = on passives around a
   * jewel, `flask` = only while it is used, `open` = a wish does not say how much, `other` = the line does not tell what
   * it is worth.
   */
  kind: 'fixed' | 'condition' | 'radius' | 'flask' | 'open' | 'other'
  resistances: Resistance[]
  part: GearStatPart
}

export interface ResistanceReport {
  rows: ResistanceRow[]
  notes: ResistanceNote[]
}

/** Lines that raise the maximum for certain. */
const MAXIMUM_TEXTS: Record<string, readonly Resistance[]> = {
  '#% to maximum fire resistance': ['fire'],
  '#% to maximum cold resistance': ['cold'],
  '#% to maximum lightning resistance': ['lightning'],
  '#% to maximum chaos resistance': ['chaos'],
  '#% to all maximum elemental resistances': ELEMENTAL_RESISTANCES,
  '#% to all maximum resistances': RESISTANCES
}
const FREE_OF_PENALTY = /^(fire|cold|lightning) resistance is unaffected by area penalties$/
const FIXED = /^(?:fire|cold|lightning|chaos) resistance is zero$|^you have no (?:fire|cold|lightning|chaos|elemental) resistances?$|^your maximum resistances are /
/** Resistances of somebody else, or things that only look at the own ones. */
const NOT_OWN = /\b(?:minions?|companions?|enem(?:y|ies)|monsters?|honour|penetrates?|exposure|ice crystals|abyssal wasting|uncapped)\b|^allies\b|^convert /
/** What a line counts by is not what it gives: "per Equipped Item with a Fire Resistance Modifier". */
const COUNTED_BY = / (?:per|for each|while|when|if) .*$/

const clean = (statText: string) => statText.replace(STAT_SCOPE_SUFFIX, '').toLowerCase()

/** Resistances a line names; all of them when it does not say which. */
function namedResistances(text: string): Resistance[] {
  const given = text.replace(COUNTED_BY, '')
  const named = RESISTANCES.filter(resistance => given.includes(resistance) || (resistance !== 'chaos' && given.includes('elemental')))
  return named.length ? named : [...RESISTANCES]
}

function noteKind(text: string, { group, scope }: GearStat): ResistanceNote['kind'] {
  if (group === 'flask') return 'flask'
  if (FIXED.test(text)) return 'fixed'
  return scope === 'condition' || scope === 'radius' ? scope : 'other'
}

interface Given {
  value: number
  limit?: 'min'
  /** A wish asks for it without a minimum. */
  open: GearStatPart[]
}

/** Adds up what is certain. An upper limit of a wish says nothing about how much there is. */
function givenBy(parts: GearStatPart[]): Given {
  const open = parts.filter(({ values, limit }) => !values.length || limit === 'max')
  const known = parts.filter(part => !open.includes(part))
  return {
    value: known.reduce((sum, { values }) => sum + values[0]!, 0),
    ...(parts.some(({ limit }) => limit) ? { limit: 'min' } : {}),
    open
  }
}

interface OwnLines {
  maximum: Record<Resistance, GearStatPart[]>
  freeOfPenalty: Record<Resistance, GearStatPart[]>
  notes: ResistanceNote[]
}

/** Sorts the lines without a sum of their own by what they do to the resistances. */
function readLines(stats: GearStat[]): OwnLines {
  const none = (): Record<Resistance, GearStatPart[]> => ({ fire: [], cold: [], lightning: [], chaos: [] })
  const lines: OwnLines = { maximum: none(), freeOfPenalty: none(), notes: [] }
  for (const stat of stats) {
    const text = clean(stat.statText ?? '')
    if (!text.includes('resistance') || NOT_OWN.test(text)) continue
    const isWorn = stat.group === 'gear'
    const free = text.match(FREE_OF_PENALTY)?.[1] as Resistance | undefined
    if (isWorn && free) lines.freeOfPenalty[free].push(...stat.parts)
    else if (isWorn && Object.hasOwn(MAXIMUM_TEXTS, text)) {
      for (const resistance of MAXIMUM_TEXTS[text]!) lines.maximum[resistance].push(...stat.parts)
    } else lines.notes.push(...stat.parts.map(part => ({ kind: noteKind(text, stat), resistances: namedResistances(text), part })))
  }
  return lines
}

/** `stage` = another point of progress with the bonuses of today. */
export function buildResistances(sums: GearStats, character?: GearCharacter, stage: ResistanceStageId = stageOf(character)): ResistanceReport {
  const lines = readLines(sums.stats)
  const bonuses = bonusResistances(character)
  const open = new Map<GearStatPart, Resistance[]>()
  const rows = RESISTANCES.map((resistance): ResistanceRow => {
    const gear = givenBy(gearStatOf(sums, `${resistance}Resistance`)?.parts ?? [])
    const raised = givenBy(lines.maximum[resistance])
    for (const part of [...gear.open, ...raised.open]) open.set(part, [...open.get(part) ?? [], resistance])
    const rest = character?.rest?.[resistance]
    const freeOfPenalty = lines.freeOfPenalty[resistance]
    const penalty = resistance === 'chaos' || freeOfPenalty.length ? 0 : penaltyOf(stage)
    const total = gear.value + bonuses[resistance] + (rest ?? 0) - penalty
    const highest = BASE_MAXIMUM_RESISTANCE + raised.value + (character?.maximum?.[resistance] ?? 0)
    const maximum = Math.min(HIGHEST_MAXIMUM_RESISTANCE, highest)
    const maximumLimit = highest < HIGHEST_MAXIMUM_RESISTANCE ? raised.limit : undefined
    const missingLimit = limitOfDifference(gear.limit, maximumLimit)
    return {
      resistance,
      gear: gear.value,
      bonus: bonuses[resistance],
      ...(rest === undefined ? {} : { rest }),
      penalty,
      total,
      maximum,
      shown: Math.min(total, maximum),
      missing: Math.max(0, maximum - total),
      ...(gear.limit ? { limit: gear.limit } : {}),
      ...(maximumLimit ? { maximumLimit } : {}),
      ...(missingLimit ? { missingLimit } : {}),
      freeOfPenalty,
      isFixed: lines.notes.some(note => note.kind === 'fixed' && note.resistances.includes(resistance))
    }
  })
  return { rows, notes: [...lines.notes, ...[...open].map(([part, resistances]) => ({ kind: 'open' as const, resistances, part }))] }
}

export const rowOf = ({ rows }: Pick<ResistanceReport, 'rows'>, resistance: Resistance): ResistanceRow => rows.find(row => row.resistance === resistance)!

/** Elements that are below the maximum later on, with the gear and the bonuses of today. */
export function resistanceOutlook(sums: GearStats, character?: GearCharacter): Array<{ stage: ResistanceStageId, short: ResistanceRow[] }> {
  return laterStages(character).map(stage => ({
    stage,
    short: buildResistances(sums, character, stage).rows.filter(({ resistance, missing, isFixed }) => resistance !== 'chaos' && missing > 0 && !isFixed)
  }))
}

// Comparing with the game

/** What the character window shows: `76% (88%)`. */
export interface ResistanceReading {
  /** In brackets, without the maximum. */
  total: number
  /** In front of it. It tells the maximum when it is lower. */
  shown?: number
}
export type ResistanceReadings = Partial<Record<Resistance, ResistanceReading>>

/** The number in front is never the higher one, and never above the highest maximum. */
export function isPossibleReading({ total, shown }: ResistanceReading): boolean {
  return Number.isFinite(total) && (shown === undefined || (shown <= total && shown <= HIGHEST_MAXIMUM_RESISTANCE))
}

/**
 * Finds out what is missing between the page and the game and keeps only that, so the result stays right when the gear
 * changes afterwards. Progress, weapon set and gear have to be the same as in the game at that moment.
 */
export function matchWithGame(sums: GearStats, character: GearCharacter | undefined, readings: ResistanceReadings): GearCharacter | undefined {
  const rows = buildResistances(sums, { ...character, rest: undefined, maximum: undefined }).rows
  const rest = { ...character?.rest }
  const maximum = { ...character?.maximum }
  for (const row of rows) {
    const reading = readings[row.resistance]
    if (!reading || !isPossibleReading(reading) || row.isFixed) continue
    rest[row.resistance] = reading.total - row.total
    if (reading.shown !== undefined && reading.shown < reading.total) maximum[row.resistance] = reading.shown - row.maximum
  }
  return cleanCharacter({ ...character, rest, maximum })
}
