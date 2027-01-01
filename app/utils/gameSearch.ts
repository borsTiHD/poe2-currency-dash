import { itemClassOf } from './itemClasses'
import { effectiveMinMatches, isActiveRow, isStatRow, PROPERTIES, rowLimit, type EditorRowLabel, type ItemEditorRow, type ItemEditorState, type ItemPropertyId, type ItemTotalId, type RowSide } from './itemEditor'
import type { TradeStat } from './tradeStatMatch'

/** Search fields of the game cut off everything behind it (since patch 0.5.0). */
export const GAME_SEARCH_MAX_LENGTH = 250

/**
 * How the text differs from the editor: `omitted` = not in it at all, `unchecked` = without its limits,
 * `single` = the sum of several mods has to come from one of them, `quality` = quality strengthens the value, but the
 * searched item text names the one without it.
 */
export type GameSearchDeviation = 'omitted' | 'unchecked' | 'single' | 'quality'

export interface GameSearch {
  /** For the search field at vendors and in the stash; empty without anything the game can search. */
  text: string
  tooLong: boolean
  deviations: Array<{ kind: GameSearchDeviation, rows: ItemEditorRow[] }>
  /** Minimum values are rounded down, because it would not fit otherwise. */
  rounded: boolean
  /** "At least 2 of 3 mods" is not possible, so all of them are asked for. */
  needsAll: boolean
}

interface Limits { min?: number, max?: number }
/** Only a long search needs the short wording, which takes a comparison with the whole list. */
interface Term { long: string, short: () => string, deviation?: GameSearchDeviation }

const digitClass = (from: number, to: number) => from === to ? `${from}` : from === 0 && to === 9 ? '\\d' : to === from + 1 ? `[${from}${to}]` : `[${from}-${to}]`

/** Alternatives for all numbers between two of the same length. */
function sameLengthRange(from: string, to: string): string[] {
  if (from === to) return [from]
  const rest = from.length - 1
  const [first, last] = [Number(from[0]), Number(to[0])]
  if (!rest) return [digitClass(first, last)]
  if (first === last) return sameLengthRange(from.slice(1), to.slice(1)).map(part => `${first}${part}`)
  const low = /^0*$/.test(from.slice(1)) ? [] : sameLengthRange(from.slice(1), '9'.repeat(rest)).map(part => `${first}${part}`)
  const high = /^9*$/.test(to.slice(1)) ? [] : sameLengthRange('0'.repeat(rest), to.slice(1)).map(part => `${last}${part}`)
  const [start, end] = [low.length ? first + 1 : first, high.length ? last - 1 : last]
  return [...low, ...(start <= end ? [digitClass(start, end) + '\\d'.repeat(rest)] : []), ...high]
}

/** Puts the decimal point into an alternative; a class like `[3-9]` counts as one digit. */
function withPoint(part: string, decimals: number): string {
  if (!decimals) return part
  const digits = part.match(/\[[^\]]*\]|\\d|\d/g)!
  return [...digits.slice(0, -decimals), '\\.', ...digits.slice(-decimals)].join('')
}

/**
 * Pattern for a number between the limits; the game cannot compare. Only for the start of a number. Without a
 * maximum the rest of the number does not matter, with one the caller has to check that it ends there.
 * `decimals` = decimals the game always shows, e.g. `1.40` attacks per second.
 */
export function numberPattern({ min, max }: Limits, decimals = 0): string {
  const step = 10 ** decimals
  // Rounded so that the search rather finds too much than too little. 1e-9: 1.4 * 100 is 139.99999999999997
  const low = Math.max(0, Math.floor((min ?? 0) * step + 1e-9))
  const text = String(low).padStart(decimals + 1, '0')
  const high = max === undefined ? undefined : String(Math.max(low, Math.ceil(max * step - 1e-9))).padStart(text.length, '0')
  const parts: string[] = []
  for (let length = text.length; length <= (high ?? text).length; length++) {
    const from = length === text.length ? text : `1${'0'.repeat(length - 1)}`
    const to = high?.length === length ? high : '9'.repeat(length)
    parts.push(...sameLengthRange(from, to).map(part => withPoint(part, decimals)))
  }
  if (high === undefined) parts.push('\\d'.repeat(text.length - decimals + 1))
  return parts.length > 1 ? `(${parts.join('|')})` : parts[0]!
}

const escapePattern = (text: string) => text.toLowerCase().replace(/"/g, '').replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
/** `Item level: 82` can be the end of a line, `+32(31-33) to` cannot. */
const NUMBER_END = '(\\D|$)'
const hasLimits = ({ min, max }: Limits) => (min !== undefined && min > 0) || max !== undefined
const NUMBER = /[+-]?\d+(?:\.\d+)?/g

const PROPERTY_LINES: Partial<Record<EditorRowLabel, [long: string, short: string]>> = {
  ar: ['armour: ', 'mour: '],
  ev: ['evasion rating: ', 'n rating: '],
  es: ['energy shield: ', 'shield: '],
  ward: ['runic ward: ', 'ward: '],
  block: ['block chance: ', 'k chance: '],
  spirit: ['spirit: ', 'spirit: '],
  crit: ['critical hit chance: ', 't chance: '],
  aps: ['attacks per second: ', 'r second: '],
  reload_time: ['reload time: ', 'd time: '],
  ilvl: ['item level: ', 'm level: '],
  quality: ['quality.*: \\+', 'quality.*: \\+']
} satisfies Partial<Record<ItemPropertyId | 'ilvl' | 'quality', [string, string]>>

/** Mods that count for a total. */
const TOTAL_LINES: Record<ItemTotalId, [long: string, short: string]> = {
  life: ['maximum life', 'm life'],
  mana: ['maximum mana', 'm mana'],
  energyShield: ['maximum energy shield', 'm energy sh'],
  elementalResistance: ['(fire|cold|lightning|elemental) resistance', '(fire|cold|ning|tal) res'],
  fireResistance: ['(fire|elemental).* resistance', '(fire|tal).* res'],
  coldResistance: ['(cold|elemental).* resistance', '(cold|tal).* res'],
  lightningResistance: ['(lightning|elemental).* resistance', '(ning|tal).* res'],
  chaosResistance: ['chaos resistance', 'chaos res'],
  strength: ['(strength|all attributes)', '(stren|all att)'],
  dexterity: ['(dexterity|all attributes)', '(dext|all att)'],
  intelligence: ['(intelligence|all attributes)', '(intel|all att)'],
  allAttributes: ['all attributes', 'all att'],
  movementSpeed: ['increased movement speed', 'increased mov']
}

function valueTerm([long, short]: [string, string], limits: Limits, decimals: number): Term {
  const number = numberPattern(limits, decimals) + (limits.max === undefined ? '' : NUMBER_END)
  return { long: long + number, short: () => short + number }
}

function totalTerm(row: ItemEditorRow, limits: Limits): Term {
  const id = row.label as ItemTotalId
  const [long, short] = TOTAL_LINES[id]
  // One mod never has the resistance of a whole item.
  const checked = hasLimits(limits) && id !== 'elementalResistance'
  const start = checked ? `^${id === 'movementSpeed' ? '' : '\\+'}${numberPattern(limits)}${limits.max === undefined ? '' : '\\D'}.*` : id === 'movementSpeed' ? '' : '^\\+.*'
  return {
    long: start + long,
    short: () => start + short,
    deviation: !hasLimits(limits) || id === 'movementSpeed' ? undefined : checked ? 'single' : 'unchecked'
  }
}

/** Finds the shortest unmistakable part of a mod text. */
type Shorten = (words: string, before?: string) => string

const statLines = (text: string) => text.toLowerCase().replace(/ \((?:local|global)\)$/, '').split('\n').map(line => line.trim())
const afterNumber = (text: string) => text.replace(/^%?\s*/, '')

const shorteners = new WeakMap<TradeStat[], Shorten>()
function shortenerFor(stats: TradeStat[]): Shorten {
  const known = shorteners.get(stats)
  if (known) return known
  const lines = [...new Set(stats.flatMap(stat => [stat.text, ...stat.aliases]).flatMap(statLines))]
  const found = new Map<string, string>()
  const shorten: Shorten = (words, before) => {
    const key = `${before ?? '-'}#${words}`
    const cached = found.get(key)
    if (cached !== undefined) return cached
    const others = lines
      .flatMap(line => before === undefined ? [line] : line.startsWith(`${before}#`) ? [afterNumber(line.slice(before.length + 1))] : [])
      .filter(line => !line.includes(words))
      .join('\n')
    const short = shortestPart(words, others, before === undefined ? MIN_PART_LENGTH.anywhere : MIN_PART_LENGTH.afterValue)
    found.set(key, short)
    return short
  }
  shorteners.set(stats, shorten)
  return shorten
}

/** Without a value in front the part is looked for in the whole item text, also in names and flavour texts. */
const MIN_PART_LENGTH = { afterValue: 4, anywhere: 8 }
function shortestPart(words: string, others: string, minLength: number): string {
  for (let length = minLength; length < words.length; length++) {
    const parts = Array.from({ length: words.length - length + 1 }, (_, at) => ({ part: words.slice(at, at + length), isStart: at === 0 || words[at - 1] === ' ' }))
      .filter(({ part }) => /^[a-z].*[a-z]$/.test(part) && !/[^a-z ,'-]/.test(part) && !others.includes(part))
    if (parts.length) return (parts.find(({ isStart }) => isStart) ?? parts[0]!).part
  }
  return words
}

/** Text of a mod as the game words it, `#` = value, and the limits for the number that is shown there. */
function wordingOf(row: ItemEditorRow, limits: Limits): { text: string, limits: Limits | null } {
  const negated = { min: limits.max === undefined ? undefined : -limits.max, max: limits.min === undefined ? undefined : -limits.min }
  const listed = (row.statText ?? row.text ?? '').replace(/ \((?:Local|Global)\)$/, '')
  if (row.kind && row.text) {
    const pattern = listed.replace(/\s+/g, ' ').split('#').map(part => part.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('[+-]?\\d+(?:\\.\\d+)?')
    if (new RegExp(`^[+-]?${pattern}$`, 'i').test(row.text.replace(/\s+/g, ' '))) return { text: listed, limits }
    // The list words it another way, e.g. increased instead of reduced.
    const numbers = row.text.match(NUMBER) ?? []
    const shown = numbers.length === 1 ? Number(numbers[0]) : undefined
    const text = row.text.replace(NUMBER, '#')
    return { text, limits: shown === undefined || !row.value ? null : shown === row.value ? limits : shown === -row.value ? negated : null }
  }
  const isNegative = (limits.min ?? limits.max ?? 0) < 0 && (limits.max ?? limits.min ?? 0) <= 0
  if (!isNegative || !/\b(?:increased|more)\b/.test(listed)) return { text: listed, limits }
  return { text: listed.replace(/\bincreased\b/, 'reduced').replace(/\bmore\b/, 'less'), limits: negated }
}

/**
 * Pattern for the sign between the words in front of a value and the value. GGG's list leaves out most of them:
 * `lasts for an additional # second` is `lasts for an additional +1 second` in the game.
 */
function signPattern(row: ItemEditorRow, before: string, after: string): string {
  // The copied text shows it.
  if (row.kind && row.text) return row.text.toLowerCase().replace(/[^\S\n]+/g, ' ').includes(`${before}+`) ? '\\+' : ''
  if (/[+-]$/.test(before)) return ''
  if (/^%? ?to /.test(after)) return '\\+'
  return /\ban additional $/.test(before) && !after.startsWith('%') ? '\\D*' : ''
}

function modTerm(row: ItemEditorRow, rowLimits: Limits, shorten: Shorten): Term {
  const { text, limits } = wordingOf(row, rowLimits)
  const lines = statLines(text)
  // The game breaks long mods into lines, and a term only looks at one of them.
  const line = lines.find(entry => entry.includes('#')) ?? lines.reduce((a, b) => b.length > a.length ? b : a)
  const parts = line.split('#')
  const wanted = hasLimits(rowLimits)
  const isNegative = (limits?.min ?? 0) < 0 || (limits?.max ?? 0) < 0
  if (parts.length === 2 && limits && hasLimits(limits) && !isNegative) {
    const before = parts[0]!
    const words = afterNumber(parts[1]!)
    // `^\D*` = the first number of the line, not one of the range behind the value: `+25(20-35)`.
    const start = before ? escapePattern(before) + signPattern(row, before, parts[1]!) : /^to /.test(words) ? '^\\+' : /^(?:increased|reduced|more|less) /.test(words) ? '^' : '^\\D*'
    const number = numberPattern(limits) + (limits.max === undefined ? '' : words ? '\\D' : NUMBER_END)
    const term = (rest: string) => start + number + (rest ? `.*${escapePattern(rest)}` : '')
    // The item text has every mod on a line of its own.
    return { long: term(words), short: () => term(words && shorten(words, before)), deviation: row.sources.length > 1 ? 'single' : undefined }
  }
  const words = parts.map((part, i) => (i ? afterNumber(part) : part).trim()).filter(part => part && part !== 'to')
  return {
    long: words.map(escapePattern).join('.*'),
    short: () => words.map(part => escapePattern(shorten(part))).join('.*'),
    deviation: wanted ? 'unchecked' : undefined
  }
}

/** Fewer digits to spell out: 28 -> 20, 147 -> 140, 1162 -> 1100. */
function roundDown(value: number): number {
  if (value < 10) return value
  const digits = String(Math.floor(value)).length
  const step = 10 ** (digits > 2 ? digits - 2 : 1)
  return Math.floor(value / step) * step
}

const isStrengthened = (row: ItemEditorRow) => Boolean(row.value && row.baseValue !== undefined)

/** The game searches the item text, where the value is the one before quality strengthens it. */
function textLimit(row: ItemEditorRow, side: RowSide, looseness: number): number | undefined {
  const limit = rowLimit(row, side, looseness)
  return limit !== undefined && isStrengthened(row) ? limit * row.baseValue! / row.value! : limit
}

function rowTerm(row: ItemEditorRow, looseness: number, shorten: Shorten, isRounded: boolean): Term | null {
  const min = textLimit(row, 'min', looseness)
  const limits = { min: isRounded && min !== undefined ? roundDown(min) : min, max: textLimit(row, 'max', looseness) }
  if (row.group === 'mod') return modTerm(row, limits, shorten)
  if (row.group === 'total') return totalTerm(row, limits)
  const line = PROPERTY_LINES[row.label!]
  if (!line) return null
  return hasLimits(limits) ? valueTerm(line, limits, PROPERTIES.find(({ id }) => id === row.label)?.decimals ?? 0) : { long: line[0].trimEnd(), short: () => line[1].trimEnd() }
}

function itemTerms(state: ItemEditorState): Term[] {
  const terms: Term[] = []
  const add = (long: string, short = long) => terms.push({ long, short: () => short })
  const itemClass = itemClassOf(state.category)
  if (state.baseType.trim()) add(escapePattern(state.baseType.trim()))
  else if (itemClass) add(`item class: ${escapePattern(itemClass)}`, `class: ${escapePattern(itemClass)}`)
  if (state.name.trim()) add(escapePattern(state.name.trim()))
  if (state.rarity === 'nonunique') add('rarity: [nmr]', 'y: [nmr]')
  else if (state.rarity !== 'any') add(`rarity: ${state.rarity}`, `y: ${state.rarity[0]}`)
  // The `!` only works inside the quotes.
  if (state.corrupted !== 'any') add(state.corrupted === 'yes' ? '^corrupted' : '!^corrupted')
  return terms
}

/**
 * Text for the search field of the game (vendors and stash), which highlights matching items. Every term in quotes
 * has to be found, each within one line of the item text as `Ctrl+C` copies it. The wording stays readable as
 * long as it fits. See `docs/trade.md` for what the game understands.
 */
export function buildGameSearch(state: ItemEditorState, stats: TradeStat[]): GameSearch {
  const shorten = shortenerFor(stats)
  const termsWith = (isRounded: boolean) => state.rows.filter(isActiveRow).map(row => ({ row, term: rowTerm(row, state.looseness, shorten, isRounded) }))
  const minMatches = effectiveMinMatches(state)
  const isAny = minMatches === 1

  const textOf = (rows: ReturnType<typeof termsWith>, wording: (term: Term) => string) => {
    const termsOf = (isStat: boolean) => rows.flatMap(({ row, term }) => term && isStatRow(row) === isStat ? [wording(term)] : [])
    const mods = [...new Set(termsOf(true))]
    return [...itemTerms(state).map(wording), ...termsOf(false), ...(isAny && mods.length ? [mods.join('|')] : mods)]
      .map(term => `"${term}"`).join(' ')
  }
  const rows = termsWith(false)
  const fits = (text: string) => text.length <= GAME_SEARCH_MAX_LENGTH
  let text = textOf(rows, term => term.long)
  if (!fits(text)) text = textOf(rows, term => term.short())
  const rounded = !fits(text)
  if (rounded) text = textOf(termsWith(true), term => term.short())

  const differences: GameSearch['deviations'] = (['omitted', 'unchecked', 'single'] as const)
    .map(kind => ({ kind, rows: rows.filter(({ term }) => (term ? term.deviation : 'omitted') === kind).map(({ row }) => row) }))
  const strengthened = rows.filter(({ row, term }) => isStrengthened(row) && (row.min ?? row.max) !== undefined && term?.deviation !== 'unchecked').map(({ row }) => row)
  const deviations = [...differences, { kind: 'quality' as const, rows: strengthened }].filter(entry => entry.rows.length)
  return { text, tooLong: !fits(text), rounded, deviations, needsAll: minMatches > 1 }
}
