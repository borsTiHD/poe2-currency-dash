import type { ModAffix, ModLadder, ModTier, ModTierTable } from '~~/shared/utils/modTiers'
import { STAT_NUMBER, STAT_SCOPE_SUFFIX, tradeStatKey, tradeStatsForClass, type TradeStatIndex } from '~~/shared/utils/tradeStats'
import { itemSlotKind } from './itemClasses'
import { isContained } from './itemEditor'
import {
  AFFIX_KINDS,
  AUGMENTED,
  decimalsIn,
  FLASK_CLASS,
  locateItemText,
  MAX_ITEM_TEXT_LENGTH,
  NAME_PREFIX,
  REMINDER_LINE,
  ROLLED_VALUE,
  SEPARATOR,
  strengthenValue,
  UNSCALABLE,
  weakestBefore,
  type ItemModKind,
  type ItemModLines,
  type ItemTextLines,
  type ParsedItemText
} from './itemText'
import { statLadders, tierOfValue } from './modTiers'
import { isDescription, splitMod, writeStat, type MatchedMod, type TradeStat } from './tradeStatMatch'

// Changes an item itself, not a search for it. The result is an item text like before, in which everything that was not
// changed stays as it is, so whatever reads items needs to know nothing about it.

/** Highest number that can be entered; no value of the game comes near it. */
export const MAX_ITEM_VALUE = 1_000_000
/** Texts without a range do not tell how exact a value can be. */
const MIN_DECIMALS = 2

// Values of the item itself, above its mods

/** In the order of the game. `pattern` = how a value is written that the item did not have before. */
const OWN_VALUES = [
  { id: 'block', name: /^(?:block chance|chance to block)$/i, pattern: 'Block chance: #%' },
  { id: 'ar', name: /^armour$/i, pattern: 'Armour: #' },
  { id: 'ev', name: /^evasion(?: rating)?$/i, pattern: 'Evasion Rating: #' },
  { id: 'es', name: /^energy shield$/i, pattern: 'Energy Shield: #' },
  { id: 'ward', name: /^(?:runic )?ward$/i, pattern: 'Runic Ward: #' },
  { id: 'spirit', name: /^spirit$/i, pattern: 'Spirit: #' },
  { id: 'physicalDamage', name: /^physical damage$/i, pattern: 'Physical Damage: #-#' },
  { id: 'elementalDamage', name: /^elemental damage$/i, pattern: 'Elemental Damage: #-#' },
  { id: 'fireDamage', name: /^fire damage$/i, pattern: 'Fire Damage: #-# (fire)' },
  { id: 'coldDamage', name: /^cold damage$/i, pattern: 'Cold Damage: #-# (cold)' },
  { id: 'lightningDamage', name: /^lightning damage$/i, pattern: 'Lightning Damage: #-# (lightning)' },
  { id: 'chaosDamage', name: /^chaos damage$/i, pattern: 'Chaos Damage: #-# (chaos)' },
  { id: 'crit', name: /^critical hit chance$/i, pattern: 'Critical Hit Chance: #%' },
  { id: 'aps', name: /^attacks per second$/i, pattern: 'Attacks per Second: #' },
  { id: 'reload_time', name: /^reload time$/i, pattern: 'Reload Time: #' }
] as const
/** Sentences of flasks and charms, which need no name of their own. */
const USAGE_VALUES = [
  { id: 'recovery', line: /^Recovers /i },
  { id: 'duration', line: /^Lasts /i },
  { id: 'charges', line: /^Consumes /i }
] as const

export type OwnValueId = typeof OWN_VALUES[number]['id'] | typeof USAGE_VALUES[number]['id']
/** What the mods of an item change on the item itself. */
export type OwnEffect = OwnValueId | 'requirements'

/** All others are whole numbers in the game. */
const WITH_DECIMALS: ReadonlySet<OwnValueId> = new Set<OwnValueId>(['crit', 'aps', 'reload_time', 'duration'])
/** `at` = place of the number: flasks recover a whole amount, but over a time like `11,70`. */
const ownDecimals = (id: OwnValueId, at: number) => WITH_DECIMALS.has(id) || (id === 'recovery' && at > 0) ? MIN_DECIMALS : 0

const OWN_VALUE_ORDER: OwnEffect[] = [...OWN_VALUES, ...USAGE_VALUES].map(({ id }) => id)
const orderOf = (id: OwnEffect) => OWN_VALUE_ORDER.indexOf(id)

/** `line` without additions like `(augmented)`. */
function ownValueOf(line: string): OwnValueId | undefined {
  const name = line.match(/^([^:]+):/)?.[1]?.trim()
  return name ? OWN_VALUES.find(value => value.name.test(name))?.id : USAGE_VALUES.find(value => value.line.test(line))?.id
}

/** Words of a local mod -> the value it is part of. */
const LOCAL_EFFECTS: ReadonlyArray<[RegExp, OwnEffect]> = [
  [/\barmour\b/i, 'ar'],
  [/\bevasion\b/i, 'ev'],
  [/\benergy shield\b/i, 'es'],
  [/\brunic ward\b/i, 'ward'],
  [/\bblock chance\b/i, 'block'],
  [/\bphysical damage\b/i, 'physicalDamage'],
  [/\bfire damage\b/i, 'fireDamage'],
  [/\bcold damage\b/i, 'coldDamage'],
  [/\blightning damage\b/i, 'lightningDamage'],
  [/\bcritical hit chance\b/i, 'crit'],
  [/\battack speed\b/i, 'aps']
]
/** Mods of flasks and charms that are part of what the item says above them. */
const USAGE_EFFECTS: ReadonlyArray<[RegExp, OwnEffect]> = [
  [/^#% increased (?:amount recovered|(?:life|mana) recovered)$/i, 'recovery'],
  [/^#% increased recovery rate$/i, 'recovery'],
  [/^#% increased (?:charges per use|maximum charges)$/i, 'charges'],
  [/^#% increased duration$/i, 'duration']
]
const LESS_REQUIRED = /^(?:#% increased|has no) attribute requirements$/i

function effectsOf(line: string, itemClass: string): OwnEffect[] {
  const text = line.replace(STAT_NUMBER, '#').replace(/\breduced\b/i, 'increased')
  if (LESS_REQUIRED.test(text)) return ['requirements']
  const effects = FLASK_CLASS.test(itemClass) ? USAGE_EFFECTS : isContained(text, itemSlotKind(itemClass)) ? LOCAL_EFFECTS : []
  return effects.filter(([pattern]) => pattern.test(text)).map(([, effect]) => effect)
}

// Reading

/** A number that can be changed. */
export interface EditableNumber {
  /** Its place, the key in `ItemEdit.values`. */
  key: string
  /** As the game shows it, so strengthened by quality. */
  value: number
  decimals: number
  /** Can be below zero. */
  isSigned: boolean
  /** Quality of jewellery strengthens it by this many percent, and the text has the value before. */
  increase?: number
}

export interface EditableValue {
  id: OwnValueId
  /** Of flasks and charms: the whole sentence. */
  text?: string
  numbers: EditableNumber[]
}

/** One stat of a mod. */
export interface EditablePart {
  /** With the values the game shows. */
  text: string
  /** Missing for a line GGG's list does not know. */
  match?: MatchedMod
  numbers: EditableNumber[]
}

/** A mod that is changed or removed as a whole, with all its stats. */
export interface EditableMod {
  key: string
  kind: ItemModKind
  affix?: ModAffix
  /** As the text names it. */
  tier?: number
  parts: EditablePart[]
  lines: ItemModLines
}

export interface EditableItem {
  text: string
  item: ParsedItemText
  places: ItemTextLines
  values: EditableValue[]
  mods: EditableMod[]
}

interface RawNumber {
  sign: string
  digits: string
  range: string
  /** As written, without quality. */
  value: number
}

const RAW_NUMBER = new RegExp(`([+-]?)${ROLLED_VALUE.source}`, 'g')
/** Numbers above the mods can have a thousands separator, or a decimal comma: `over 11,70 Seconds`. */
const OWN_NUMBER = /\d+(?:,\d{3}(?!\d))*(?:[.,]\d+)?/g

const rawNumbers = (line: string): RawNumber[] => Array.from(line.matchAll(RAW_NUMBER), ([, sign, digits, range]) =>
  ({ sign: sign!, digits: digits!, range: range ?? '', value: Number(`${sign === '-' ? '-' : ''}${digits}`) }))

const THOUSANDS = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/
const readOwnNumber = (token: string) => Number(THOUSANDS.test(token) ? token.replace(/,/g, '') : token.replace(',', '.'))

const numberKey = (line: number | OwnValueId, at: number) => `${line}.${at}`

function readOwnValues(raw: string[], places: ItemTextLines): EditableValue[] {
  return [...places.properties, ...places.usage].flatMap((line): EditableValue[] => {
    const text = raw[line]!.trim().replace(AUGMENTED, '')
    const id = ownValueOf(text)
    if (!id) return []
    const numbers = (raw[line]!.match(OWN_NUMBER) ?? []).map((token, at) => ({ key: numberKey(line, at), value: readOwnNumber(token), decimals: ownDecimals(id, at), isSigned: false }))
    return [{ id, ...(USAGE_VALUES.some(value => value.id === id) ? { text } : {}), numbers }]
  })
}

/** The item with everything that can be changed; `null` when the text is no item. */
export function readEditableItem(text: string, index: TradeStatIndex): EditableItem | null {
  const result = locateItemText(text)
  if (!result.ok) return null
  const { item, places } = result
  const raw = text.split('\n')
  const mods = item.mods.flatMap((mod, at): EditableMod[] => {
    const { header, lines } = places.mods[at]!
    const { kind, affix, tier, increase, strengthened } = mod
    const parts = splitMod(mod, item.itemClass, index).filter(part => part.match || !isDescription(mod, mod.lines[part.at]!)).map(({ at: first, length, match }) => {
      const own = lines.slice(first, first + length)
      const numbers = own.flatMap(line => rawNumbers(raw[line]!).map((number, place) => ({ ...number, key: numberKey(line, place), isFixed: UNSCALABLE.test(raw[line]!.trim()) })))
      const hasRanges = numbers.some(({ range }) => range)
      const isValue = (place: number) => match ? match.rolls.length === numbers.length && match.rolls[place] : !hasRanges || numbers[place]!.range
      return {
        lines: own,
        text: match?.text ?? (strengthened ?? mod.lines)[first]!,
        ...(match ? { match } : {}),
        numbers: numbers.filter((_, place) => isValue(place)).map(({ key, sign, digits, range, value, isFixed }): EditableNumber => {
          const exact = decimalsIn(digits + range)
          const isStrengthened = increase && !isFixed
          return {
            key,
            value: isStrengthened ? strengthenValue(value, increase, exact) : value,
            decimals: isStrengthened ? exact : Math.max(MIN_DECIMALS, exact),
            isSigned: sign !== '',
            ...(isStrengthened ? { increase } : {})
          }
        })
      }
    })
    const build = (own: typeof parts, place: ItemModLines): EditableMod => ({
      key: String(place.header ?? place.lines[0]),
      kind,
      ...(affix ? { affix } : {}),
      ...(tier === undefined ? {} : { tier }),
      parts: own.map(({ lines: _, ...part }) => part),
      lines: place
    })
    if (!parts.length) return []
    // Without a header only the stat list tells where a mod ends.
    return header === undefined ? parts.map(part => build([part], { lines: part.lines })) : [build(parts, { header, lines })]
  })
  return { text, item, places, values: readOwnValues(raw, places), mods }
}

// What can be entered

const roundTo = (value: number, decimals: number) => Math.round(value * 10 ** decimals) / 10 ** decimals

/** Value for the text. Quality does not reach every number, then it is the next lower one. */
function valueBefore(shown: number, { increase, decimals }: EditableNumber): number {
  if (!increase) return shown
  const weakest = weakestBefore(shown, increase, decimals)
  const isHigher = Math.abs(strengthenValue(weakest, increase, decimals)) > Math.abs(shown) + 1e-9
  return isHigher ? roundTo(weakest - Math.sign(shown) / 10 ** decimals, decimals) : weakest
}

/** What is entered when somebody types this value. */
export function possibleValue(number: EditableNumber, typed: number): number {
  const limited = Math.min(MAX_ITEM_VALUE, Math.max(number.isSigned ? -MAX_ITEM_VALUE : 0, Number.isFinite(typed) ? typed : number.value))
  // The present one is always possible.
  const shown = limited === number.value ? limited : roundTo(limited, number.decimals) || 0
  return number.increase && shown !== number.value ? strengthenValue(valueBefore(shown, number), number.increase, number.decimals) || 0 : shown
}

/** A mod the item did not have. */
export interface AddedMod {
  key: string
  /** Wording of GGG's list, `#` = value. */
  statText: string
  /** The wording of the game for values below zero, e.g. `reduced`. */
  negativeText?: string
  /** One per `#`, missing until it is entered. */
  values: Array<number | undefined>
  /** Missing when nobody knows it. */
  affix?: ModAffix
  /** Tiers on this item class. */
  ladders: ModLadder[]
}

/** Ids of a stat as prefix or suffix; empty for stats that are never one. */
const affixIds = ({ origins }: TradeStat) => [...AFFIX_KINDS].flatMap(kind => origins[kind] ?? [])

/** Prefixes and suffixes that can be added to an item of this class. Texts GGG lists twice come once. */
export function addableStats(stats: TradeStat[], itemClass: string, tiers: ModTierTable | null): Set<TradeStat> {
  const groups = new Map<string, TradeStat[]>()
  for (const stat of stats) {
    if (!affixIds(stat).length) continue
    const key = tradeStatKey(stat.text)
    groups.set(key, [...groups.get(key) ?? [], stat])
  }
  return new Set([...groups.values()].flatMap((group) => {
    const scopeOf = ({ text }: TradeStat) => text.match(STAT_SCOPE_SUFFIX)?.[1]
    const fitting = tradeStatsForClass(group.map((stat) => {
      const scope = scopeOf(stat)
      return { stat, scope: scope === 'Local' || scope === 'Global' ? undefined : scope }
    }), itemClass).map(({ stat }) => stat)
    const isOwn = (stat: TradeStat) => scopeOf(stat) === 'Local' && isContained(stat.text.replace(STAT_SCOPE_SUFFIX, ''), itemSlotKind(itemClass))
    return fitting.find(stat => statLadders(affixIds(stat), itemClass, tiers).length) ?? fitting.find(isOwn) ?? fitting[0] ?? []
  }))
}

/** `tierClass` = class the tiers are read for, missing for uniques. */
export function newAddedMod(stat: TradeStat, key: string, tierClass: string | undefined, tiers: ModTierTable | null): AddedMod {
  const ladders = statLadders(affixIds(stat), tierClass, tiers)
  const affixes = new Set(ladders.map(({ affix }) => affix))
  const statText = stat.text.replace(STAT_SCOPE_SUFFIX, '')
  const reduced = statText.replace(/\bincreased\b/, 'reduced')
  return {
    key,
    statText,
    ...(reduced !== statText && stat.aliases.some(alias => alias.replace(STAT_SCOPE_SUFFIX, '') === reduced) ? { negativeText: reduced } : {}),
    values: Array.from({ length: statText.split('#').length - 1 }, () => undefined),
    ...(affixes.size === 1 ? { affix: ladders[0]!.affix } : {}),
    ladders
  }
}

/** The numbers of an added mod, which can be entered like those of the others. */
export function addedNumbers({ key, statText, negativeText, values }: AddedMod): EditableNumber[] {
  const isSigned = Boolean(negativeText) || /[+-]#/.test(statText) || (values.length === 1 && /^#%? to /.test(statText))
  return values.map((value, at) => ({ key: `${key}.${at}`, value: value ?? 0, decimals: MIN_DECIMALS, isSigned }))
}

export const isComplete = ({ values }: AddedMod): boolean => values.every(value => value !== undefined)

const meanOf = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined

/** Tiers that fit the chosen affix. */
export const laddersOf = ({ ladders, affix }: AddedMod): ModLadder[] => affix ? ladders.filter(ladder => ladder.affix === affix) : ladders

export function addedTier(mod: AddedMod): number | undefined {
  return isComplete(mod) ? tierOfValue(meanOf(mod.values as number[]), laddersOf(mod)) : undefined
}

export function addedText(mod: AddedMod): string {
  const values = mod.values.filter(value => value !== undefined)
  return values.length === 1 && values[0]! < 0 && mod.negativeText
    ? writeStat(mod.negativeText, [Math.abs(values[0]!)])
    : writeStat(mod.statText, mod.values.every(value => value !== undefined) ? values : [])
}

/** What the visitor changed since the editor was opened. */
export interface ItemEdit {
  /** Shown values by the key of their number; for a value the item did not have, its id and the place of the number. */
  values: Record<string, number>
  /** Keys of mods. */
  removed: string[]
  added: AddedMod[]
}
export const emptyEdit = (): ItemEdit => ({ values: {}, removed: [], added: [] })

/** Values that can be entered for one the item does not have yet. */
export function missingValue(id: string): EditableValue | undefined {
  const value = OWN_VALUES.find(entry => entry.id === id)
  return value && { id: value.id, numbers: Array.from({ length: value.pattern.split('#').length - 1 }, (_, at) => ({ key: numberKey(value.id, at), value: 0, decimals: ownDecimals(value.id, at), isSigned: false })) }
}

/** Text of a part with the values of the edit. */
export function editedText({ text, match, numbers }: EditablePart, { values }: ItemEdit): string {
  let at = -1
  let next = 0
  const hasAll = (text.match(STAT_NUMBER) ?? []).length === numbers.length
  return text.replace(STAT_NUMBER, (token) => {
    at++
    if (match ? !match.rolls[at] : !hasAll) return token
    const number = numbers[next++]
    const value = number && values[number.key]
    return !number || value === undefined || value === number.value ? token : signed(value, /^[+-]/.test(token)) + formatNumber(Math.abs(value))
  })
}

/** Tier of a stat with the values of the edit; only one that is certain. */
export function editedTier({ match, numbers }: EditablePart, { values }: ItemEdit, ladders: ModLadder[]): number | undefined {
  if (!match || !numbers.length) return undefined
  const isChanged = numbers.some(({ key, value }) => values[key] !== undefined && values[key] !== value)
  const before = meanOf(numbers.map(number => valueBefore(values[number.key] ?? number.value, number)))!
  const value = isChanged ? match.inverted ? -Math.abs(before) : before : match.baseValue ?? match.value
  return tierOfValue(value, ladders, isChanged ? undefined : match.tier)
}

/** Value of the start of a tier, as the game shows it on this item. */
export function valueOfTier({ match, numbers: [number] }: EditablePart, [, weakest]: ModTier): number {
  const value = match?.inverted ? Math.abs(weakest) : weakest
  return number?.increase ? strengthenValue(value, number.increase, number.decimals) : value
}

// Writing

const signed = (value: number, hasSign: boolean) => hasSign ? value < 0 ? '-' : '+' : ''

function formatNumber(value: number, decimals = 0): string {
  const text = String(roundTo(value, 6))
  return decimalsIn(text) < decimals ? value.toFixed(decimals) : text
}

/** Like the number it replaces: `1.20` stays with two decimals, `1,748` with its comma. */
function formatOwnNumber(value: number, token: string): string {
  const isThousands = THOUSANDS.test(token)
  const hasComma = !isThousands && token.includes(',')
  const text = formatNumber(value, decimalsIn(isThousands ? token.replace(/,/g, '') : token.replace(',', '.')))
  if (isThousands) return text.replace(/^\d+/, digits => digits.replace(/\B(?=(?:\d{3})+$)/g, ','))
  return hasComma ? text.replace('.', ',') : text
}

function isInRange(value: number, range: string): boolean {
  const limits = Array.from(range.matchAll(/(?<![\d.])-?\d+(?:\.\d+)?/g), ([limit]) => Number(limit))
  if (!limits.length) return false
  // Some texts name the range of a value below zero without its sign.
  const compared = limits.every(limit => limit >= 0) ? Math.abs(value) : value
  return compared >= Math.min(...limits) && compared <= Math.max(...limits)
}

/** Lines of a mod with the explanations in brackets that belong to it, which the game puts below. */
function linesOf({ header, lines }: ItemModLines, raw: string[]): number[] {
  const own = new Set([...(header === undefined ? [] : [header]), ...lines])
  const isNote = (at: number) => at < raw.length && REMINDER_LINE.test(raw[at]!.trim())
  let last = Math.max(...own)
  while (isNote(last + 1)) last++
  return Array.from({ length: last - Math.min(...own) + 1 }, (_, at) => Math.min(...own) + at).filter(at => own.has(at) || isNote(at))
}

const AFFIX_NAME = /"([^"]+)"/
const nameIn = (header: string | undefined) => header?.match(AFFIX_NAME)?.[1]

/** Writes the changed values of a mod. A value the named tier cannot have takes everything with it that describes the tier. */
function writeMod(raw: string[], mod: EditableMod, { values }: ItemEdit) {
  const numbers = new Map(mod.parts.flatMap(part => part.numbers).map(number => [number.key, number]))
  const changed = new Map([...numbers].flatMap(([key, number]) => values[key] === undefined || values[key] === number.value ? [] : [[key, valueBefore(values[key], number)] as const]))
  if (!changed.size) return
  const fits = mod.lines.lines.every(line => rawNumbers(raw[line]!).every(({ range }, at) => {
    const value = changed.get(numberKey(line, at))
    return value === undefined || isInRange(value, range)
  }))
  for (const line of mod.lines.lines) {
    let at = 0
    raw[line] = raw[line]!.replace(RAW_NUMBER, (token: string, sign: string, digits: string, range = '') => {
      const key = numberKey(line, at++)
      const value = changed.get(key)
      // The range also tells how exactly quality strengthens the value.
      const decimals = numbers.get(key)?.increase && !fits ? decimalsIn(digits + range) : 0
      if (value === undefined) return fits ? token : `${sign}${formatNumber(Number(digits), Math.max(decimals, decimalsIn(digits)))}`
      return `${signed(value, sign !== '')}${formatNumber(Math.abs(value), decimals)}${fits ? range : ''}`
    })
  }
  if (!fits && mod.lines.header !== undefined) raw[mod.lines.header] = raw[mod.lines.header]!.replace(/\s*"[^"]*"/, '').replace(/\s*\(Tier: \d+\)/i, '')
}

function addedLines(mod: AddedMod, { rarity, quality, itemClass }: ParsedItemText, hasHeader: boolean): string[] {
  const lines = addedText(mod).split('\n').map(line => line.trim())
  if (!hasHeader) return lines
  // Quality of jewellery can be part of the entered value, and tiers do not know it.
  const tier = quality && itemSlotKind(itemClass) === 'other' ? undefined : addedTier(mod)
  const type = rarity === 'unique' ? 'Unique' : mod.affix === 'prefix' ? 'Prefix' : mod.affix === 'suffix' ? 'Suffix' : 'Explicit'
  return [`{ ${type} Modifier${tier && mod.affix ? ` (Tier: ${tier})` : ''} }`, ...lines]
}

/** Magic items have the names of their affixes in front of and behind the base type. */
function withoutAffixNames(title: string, gone: ReadonlySet<string>): string {
  const [, start = '', name = '', end = ''] = title.match(/^(\s*)(.*?)(\s*)$/s) ?? []
  const quality = name.match(NAME_PREFIX)?.[0] ?? ''
  let rest = name.slice(quality.length)
  for (const affix of gone) {
    if (rest.startsWith(`${affix} `)) rest = rest.slice(affix.length + 1)
    else if (rest.endsWith(` ${affix}`)) rest = rest.slice(0, -affix.length - 1)
  }
  return start + quality + rest + end
}

const headerNames = (raw: string[], places: ItemTextLines) => places.mods.flatMap(({ header }) => nameIn(header === undefined ? undefined : raw[header]) ?? [])

/**
 * The text of the item with the changes; `tooLong` when it would not be read as a whole any more. Mods without all of
 * their values are left out.
 */
export function editItemText({ text, item, places, values, mods }: EditableItem, edit: ItemEdit): { ok: true, text: string } | { ok: false, problem: 'tooLong' } {
  const before = text.split('\n')
  const raw: string[] = [...before]
  const gone = new Set<number>()
  const inserted = new Map<number, string[]>()
  const insert = (after: number, lines: string[]) => inserted.set(after, [...inserted.get(after) ?? [], ...lines])
  const isSeparator = (at: number) => SEPARATOR.test(before[at]!.trim())
  const separator = before.find((_, at) => isSeparator(at))?.trim() ?? '--------'
  const sectionEnd = (at: number) => {
    while (at + 1 < before.length && !isSeparator(at + 1)) at++
    return at
  }

  // Values of the item itself
  const ownLines = new Map<OwnEffect, number>()
  for (const { id, numbers } of values) {
    const line = Number(numbers[0]?.key.split('.')[0])
    if (!numbers.length) continue
    ownLines.set(id, Math.max(line, ownLines.get(id) ?? 0))
    let at = 0
    raw[line] = raw[line]!.replace(OWN_NUMBER, (token) => {
      const number = numbers[at++]!
      const value = edit.values[number.key]
      return value === undefined || value === number.value ? token : formatOwnNumber(value, token)
    })
  }
  for (const { id, pattern } of OWN_VALUES) {
    const entered = missingValue(id)!.numbers.map(({ key }) => edit.values[key])
    if (ownLines.has(id) || entered.some(value => value === undefined)) continue
    const line = pattern.replace(/#/g, () => formatNumber(entered.shift()!))
    const near = [...ownLines].filter(([other]) => orderOf(other) < orderOf(id)).map(([, at]) => at)
    const following = [...ownLines].filter(([other]) => orderOf(other) > orderOf(id)).map(([, at]) => at)
    if (near.length) insert(Math.max(...near), [line])
    else if (following.length) insert(Math.min(...following) - 1, [line])
    else insert(sectionEnd(places.title), [separator, line])
  }

  // Mods
  for (const mod of mods) {
    if (edit.removed.includes(mod.key)) linesOf(mod.lines, before).forEach(line => gone.add(line))
    else writeMod(raw, mod, edit)
  }
  const added = edit.added.filter(isComplete)
  if (added.length) {
    const last = mods.filter(({ kind, lines, parts }) => AFFIX_KINDS.has(kind) && (lines.header !== undefined || parts[0]?.match)).at(-1)
    if (last) insert(Math.max(...linesOf(last.lines, before)), added.flatMap(mod => addedLines(mod, item, last.lines.header !== undefined)))
    else {
      const isPrice = (line: number) => /^note:/i.test(before[line]!.trim())
      const above = [places.title, ...places.properties.filter(line => !isPrice(line)), ...mods.flatMap(({ lines }) => lines.lines)]
      insert(sectionEnd(Math.max(...above)), [separator, ...added.flatMap(mod => addedLines(mod, item, true))])
    }
  }

  // A section nothing is left of goes with the line in front of it.
  for (let start = 0; start < before.length; start++) {
    if (!isSeparator(start)) continue
    const lines = Array.from({ length: sectionEnd(start) - start }, (_, at) => start + 1 + at)
    const isEmpty = lines.every(line => gone.has(line) || !before[line]!.trim())
    if (isEmpty && lines.some(line => gone.has(line)) && ![start, ...lines].some(line => inserted.has(line))) [start, ...lines].forEach(line => gone.add(line))
  }

  if (item.rarity === 'magic') {
    const kept = new Set(headerNames(raw.map((line, at) => gone.has(at) ? '' : line), places))
    raw[places.title] = withoutAffixNames(raw[places.title]!, new Set(headerNames(before, places).filter(name => !kept.has(name))))
  }
  const lineEnd = before[0]!.endsWith('\r') ? '\r' : ''
  const result = raw.flatMap((line, at) => [...(gone.has(at) ? [] : [line]), ...(inserted.get(at) ?? []).map(added => added + lineEnd)]).join('\n')
  return result.length > MAX_ITEM_TEXT_LENGTH ? { ok: false, problem: 'tooLong' } : { ok: true, text: result }
}

// Against the original

const contentOf = (raw: string[]) => raw.map(line => line.trim()).filter(line => line && !SEPARATOR.test(line)).sort().join('\n')

/**
 * Gives mods and values that are like on the original item their own lines back, with the tier and the ranges a change
 * took away and the decimals of the game (`3` instead of `3.0`).
 * Whatever ends up with the same content is the original again, also in another order.
 */
export function restoreOriginal(text: string, original: string): string {
  const [now, before] = [locateItemText(text), locateItemText(original)]
  if (text === original || !now.ok || !before.ok) return text
  const [raw, old] = [text.split('\n'), original.split('\n')]
  const blocksOf = ({ item, places }: typeof now, lines: string[]) => places.mods.flatMap((place, at) => {
    const own = linesOf(place, lines)
    return place.header === undefined ? [] : [{ own, text: own.map(line => lines[line]!.trim()).join('\n'), shown: (item.mods[at]!.strengthened ?? item.mods[at]!.lines).join('\n') }]
  })
  const known = blocksOf(before, old)
  const open = blocksOf(now, raw).filter((block) => {
    const at = known.findIndex(({ text }) => text === block.text)
    if (at >= 0) known.splice(at, 1)
    return at < 0
  })
  const replaced = new Map<number, string[]>()
  for (const block of open) {
    const at = known.findIndex(({ shown }) => shown === block.shown)
    if (at < 0) continue
    const [{ own }] = known.splice(at, 1) as [typeof known[number]]
    block.own.forEach(line => replaced.set(line, []))
    replaced.set(block.own[0]!, own.map(line => old[line]!))
  }
  const ownLines = ({ places }: typeof now, lines: string[]) => [...places.properties, ...places.usage].filter(line => ownValueOf(lines[line]!.trim().replace(AUGMENTED, '')))
  const valuesOf = (line: string) => line.trim().replace(OWN_NUMBER, token => String(readOwnNumber(token)))
  for (const line of ownLines(now, raw)) {
    const same = ownLines(before, old).find(other => valuesOf(old[other]!) === valuesOf(raw[line]!))
    if (same !== undefined) replaced.set(line, [old[same]!])
  }
  const title = now.places.title
  const restored = raw.flatMap((line, at) => replaced.get(at) ?? [line])
  if (now.item.rarity === 'magic') {
    // Names come back with their mods.
    const kept = new Set(restored.flatMap(line => line.trim().startsWith('{') ? nameIn(line) ?? [] : []))
    restored[title] = withoutAffixNames(old[before.places.title]!, new Set(headerNames(old, before.places).filter(name => !kept.has(name))))
  }
  return contentOf(restored) === contentOf(old) ? original : restored.join('\n')
}

/** One line of the item that is different, as the game shows it. */
export interface ItemTextChange {
  /** Missing when it was added. */
  from?: string
  /** Missing when it is gone. */
  to?: string
}

/** Lines about the item itself, without the price somebody asks for it. */
function shownLines(text: string): string[] {
  const result = locateItemText(text)
  if (!result.ok) return []
  const raw = text.split('\n')
  return [
    ...[...result.places.properties, ...result.places.usage].map(line => raw[line]!.trim().replace(AUGMENTED, '')).filter(line => !/^note:/i.test(line)),
    ...result.item.mods.flatMap(mod => mod.strengthened ?? mod.lines)
  ]
}

/** What is different on an item that was changed by hand: other values first, then what is gone and what is new. */
export function itemTextChanges(before: string, after: string): ItemTextChange[] {
  const rest = shownLines(after)
  const take = (list: string[], fits: (line: string) => boolean) => {
    const at = list.findIndex(fits)
    return at < 0 ? undefined : list.splice(at, 1)[0]
  }
  const gone = shownLines(before).filter(line => take(rest, other => other === line) === undefined)
  const changed = gone.map(from => ({ from, to: take(rest, other => tradeStatKey(other) === tradeStatKey(from)) }))
  return [
    ...changed.filter(({ to }) => to !== undefined),
    ...changed.filter(({ to }) => to === undefined).map(({ from }) => ({ from })),
    ...rest.map(to => ({ to }))
  ]
}

/**
 * Values of the item that local mods are part of and that were not changed with them. Nothing recalculates them, so they
 * are still those from before.
 */
export function outdatedValues(before: string, after: string): OwnEffect[] {
  const result = locateItemText(after)
  if (!result.ok) return []
  const { item: { itemClass, requirements } } = result
  const own = new Set(shownLines(after).flatMap(line => ownValueOf(line) ?? []))
  const changes = itemTextChanges(before, after)
  const touched = new Set(changes.flatMap(({ from, to }) => ownValueOf(from ?? to!) ?? []))
  const affected = changes.flatMap(({ from, to }) => {
    const line = (to ?? from)!
    if (ownValueOf(line)) return []
    return effectsOf(line, itemClass).flatMap((effect): OwnEffect[] => {
      if (effect === 'requirements') return requirements.some(({ requirement }) => requirement !== 'level') ? [effect] : []
      // Some texts add up all elements in one line.
      const id = /^(?:fire|cold|lightning)Damage$/.test(effect) && !own.has(effect) && own.has('elementalDamage') ? 'elementalDamage' : effect
      // A percentage of nothing stays nothing, and what is gone cannot be wrong.
      return own.has(id as OwnValueId) || (to && !/%/.test(line)) ? [id] : []
    })
  })
  return [...new Set(affected)].filter(id => !touched.has(id as OwnValueId)).sort((a, b) => (orderOf(a) + 1 || Infinity) - (orderOf(b) + 1 || Infinity))
}
