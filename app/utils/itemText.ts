export type ItemTextRarity = 'normal' | 'magic' | 'rare' | 'unique' | 'other'
export type ItemModKind = 'explicit' | 'implicit' | 'enchant' | 'rune' | 'crafted' | 'fractured' | 'desecrated' | 'skill' | 'relic'

/** Kinds of mods that are prefixes or suffixes. */
export const AFFIX_KINDS: ReadonlySet<ItemModKind> = new Set<ItemModKind>(['explicit', 'crafted', 'fractured', 'desecrated'])

export interface ItemTextMod {
  kind: ItemModKind
  /** Whether the text named the mod (header or suffix); otherwise it may also be a description. */
  marked: boolean
  /** Tier named in the header, 1 = best. */
  tier?: number
  /** Named in the header, too; texts without headers do not tell it. */
  affix?: 'prefix' | 'suffix'
  /** Values as in the text. */
  lines: string[]
  /** Strengthened by quality (jewellery), in percent. The text names it in the header and the values without it. */
  increase?: number
  /** Only with `increase`: the same lines with the values the game shows and counts. */
  strengthened?: string[]
}

export interface ItemTextProperties {
  armour?: number
  evasion?: number
  energyShield?: number
  ward?: number
  block?: number
  spirit?: number
  critChance?: number
  attacksPerSecond?: number
  reloadTime?: number
  physicalDps?: number
  elementalDps?: number
}

export const ITEM_ATTRIBUTES = ['strength', 'dexterity', 'intelligence'] as const
export type ItemAttribute = typeof ITEM_ATTRIBUTES[number]
export const ITEM_REQUIREMENTS = ['level', ...ITEM_ATTRIBUTES] as const
export type ItemRequirement = typeof ITEM_REQUIREMENTS[number]

/** What the character needs for the item. */
export interface ItemTextRequirement {
  requirement: ItemRequirement
  value: number
  /** The character who copied the text did not have it at that time. */
  unmet: boolean
}

/** What the seller asks for, from the line `Note: ~b/o 10 exalted`. */
export interface ItemTextPrice {
  amount: number
  /** Short name of GGG Trade, e.g. `exalted` or `aug`. */
  currency: string
}

export interface ParsedItemText {
  itemClass: string
  rarity: ItemTextRarity
  /** Own name of rare and unique items. */
  name?: string
  /** Missing for magic items whose affix names are not in the text. */
  baseType?: string
  /** Magic items only: base type with the affixes, as the game shows it. */
  magicName?: string
  itemLevel?: number
  quality?: number
  /** As in the text, e.g. `Level 65, 121 Str`. */
  requires?: string
  /** The same, one by one. */
  requirements: ItemTextRequirement[]
  sockets: number
  corrupted: boolean
  /** Mirrored or sanctified: nothing changes its mods any more. */
  unmodifiable?: boolean
  unidentified: boolean
  properties: ItemTextProperties
  /** Effect, duration and charges of flasks and charms, without the charges they have at the moment. */
  usage: string[]
  /** How many of it can be used at once (`Limited to: 1`). */
  limit?: number
  price?: ItemTextPrice
  mods: ItemTextMod[]
}

export type ItemTextProblem = 'empty' | 'language' | 'unknown'
export type ItemTextResult = { ok: true, item: ParsedItemText } | { ok: false, problem: ItemTextProblem }

/** Lines of a mod, as their place in the text split at `\n`. */
export interface ItemModLines {
  /** `{ Prefix Modifier ... }` */
  header?: number
  /** One per entry of `lines`. */
  lines: number[]
}

/** Where the text says what, for changing it. */
export interface ItemTextLines {
  /** Last line of the name, which has the base type. */
  title: number
  /** The same order as `mods`. */
  mods: ItemModLines[]
  /** Lines like `Armour: 1748 (augmented)`. */
  properties: number[]
  /** Values of flasks and charms that are no mods. */
  usage: number[]
}

export const MAX_ITEM_TEXT_LENGTH = 10_000

export const SEPARATOR = /^-{4,}$/
const MOD_HEADER = /^\{\s*(.*?)\s*\}$/
/** `{ Implicit Modifier — Life — 20% Increased }` */
const MOD_INCREASE = /\s[—–-]\s*(\d+(?:\.\d+)?)% Increased$/i
/** Value with the range it was rolled from. */
export const ROLLED_VALUE = /(\d+(?:\.\d+)?)(\(-?\d+(?:\.\d+)?(?:\s*[-–]\s*-?\d+(?:\.\d+)?)?\))?/g
export const UNSCALABLE = /\s+[—–-]\s+Unscalable Value$/i
const MOD_SUFFIX = /\s*\((rune|augment|implicit|enchant|crafted|fractured|desecrated)\)$/i
export const REMINDER_LINE = /^\(.*\)$/
/** Skill of the base type or a mod; skills without a level are ordinary mods of unique items. */
const GRANTED_SKILL = /^Grants Skill: Level \d/i
export const FLASK_CLASS = /(?:Flasks|Charms)$/
/** Values of flasks and charms that are written like mods, changed durations with a decimal comma: `over 11,70 Seconds`. */
const FLASK_PROPERTY = /^(?:Lasts [\d.,]+ Seconds?|Consumes \d+ of \d+ Charges on use|Currently has \d+ Charges?|Recovers [\d.,]+ (?:Life|Mana) over [\d.,]+ Seconds?)$/i
const FLASK_STATE = /^Currently has /i
export const AUGMENTED = / \(augmented\)/g
/** Price of a trade tab (`~price`) or of the item itself (`~b/o`); fractions are allowed: `1/3 divine`. */
const NOTE_PRICE = /^~(?:b\/o|price)\s+(\d+(?:[.,]\d+)?)(?:\/(\d+(?:[.,]\d+)?))?\s+([a-z][a-z'-]{0,39})$/i
/** One part of `Level 61, 86 (unmet) Int`. */
const REQUIREMENT = /(Level\s+)?(\d+)((?:\s*\([^)]*\))*)\s*(Str|Dex|Int)?/gi
const REQUIRED_ATTRIBUTES: Record<string, ItemRequirement> = { str: 'strength', dex: 'dexterity', int: 'intelligence' }
export const NAME_PREFIX = /^(?:Superior|Exceptional)\s+/
const FLAG_LINES = new Set(['split', 'fractured item', 'desecrated item'])
const UNMODIFIABLE_FLAGS = new Set(['mirrored', 'sanctified', 'unmodifiable'])
const RARITIES: ItemTextRarity[] = ['normal', 'magic', 'rare', 'unique']

function firstNumber(value: string): number | undefined {
  const match = value.replace(/(\d),(?=\d{3})/g, '$1').match(/-?\d+(?:\.\d+)?/)
  return match ? Number(match[0]) : undefined
}

/** Sum of the average hits of all damage ranges, e.g. `10-20 (augmented), 5-90`. */
function averageDamage(value: string): number {
  return Array.from(value.replace(/(\d),(?=\d{3})/g, '$1').matchAll(/(\d+)\s*[-–]\s*(\d+)/g))
    .reduce((sum, match) => sum + (Number(match[1]) + Number(match[2])) / 2, 0)
}

function modKind(label: string): ItemModKind {
  // GGG Trade lists anointments (`Enhancement`) and the mods a corruption adds as enchantments.
  if (/enchant|enhancement|corruption/i.test(label)) return 'enchant'
  if (/implicit/i.test(label)) return 'implicit'
  if (/\b(?:rune|augment)\b/i.test(label)) return 'rune'
  if (/desecrated/i.test(label)) return 'desecrated'
  if (/fractured/i.test(label)) return 'fractured'
  if (/crafted/i.test(label)) return 'crafted'
  return 'explicit'
}

/** Rolled value without the additions of the detailed text: `+250(225-250)` -> `+250`, `Affinity(...)` -> `Affinity`. */
function cleanModLine(line: string): string {
  return line
    .replace(ROLLED_VALUE, '$1')
    .replace(UNSCALABLE, '')
    .replace(/\(\.\.\.\)/g, '')
    .trim()
}

export const decimalsIn = (text: string) => Math.max(0, ...Array.from(text.matchAll(/\.(\d+)/g), match => match[1]!.length))

/**
 * Value as the game shows it: rounded down to the decimals of the mod, of which a rolled value can have fewer than
 * its range (`7(7-7.9)`). Checked with listings of GGG Trade: 133 and 20 % are shown as 159, not 160.
 */
export function strengthenValue(value: number, increase: number, decimals: number): number {
  const step = 10 ** decimals
  return Math.sign(value) * Math.floor(Math.round(Math.abs(value) * step) * (100 + increase) / 100) / step
}

/** Smallest value that quality strengthens to at least the given one. */
export function weakestBefore(strengthened: number, increase: number, decimals: number): number {
  const step = 10 ** decimals
  // 1e-9: 8.88 * 100 is 888.0000000000001
  return Math.sign(strengthened) * Math.ceil(Math.abs(strengthened) * step * 100 / (100 + increase) - 1e-9) / step
}

function strengthenLine(line: string, increase: number): string {
  if (UNSCALABLE.test(line)) return line
  return line.replace(ROLLED_VALUE, (rolled: string, value: string, range = '') => `${strengthenValue(Number(value), increase, decimalsIn(rolled))}${range}`)
}

function readPrice(note: string): ItemTextPrice | undefined {
  const match = note.trim().match(NOTE_PRICE)
  if (!match) return undefined
  const [amount, divisor] = [match[1], match[2] ?? '1'].map(value => Number(value!.replace(',', '.')))
  const price = amount! / divisor!
  return Number.isFinite(price) && price > 0 ? { amount: price, currency: match[3]!.toLowerCase() } : undefined
}

function readRequirements(value: string): ItemTextRequirement[] {
  return Array.from(value.matchAll(REQUIREMENT)).flatMap(([, level, amount, marks, attribute]) => {
    const requirement = level ? 'level' : REQUIRED_ATTRIBUTES[attribute?.toLowerCase() ?? '']
    return requirement ? [{ requirement, value: Number(amount), unmet: /\bunmet\b/i.test(marks ?? '') }] : []
  })
}

interface RawProperties {
  physical: number
  elemental: number
}

/** Reads one `Name: value` line; false when it is not a known property. */
function readProperty(line: string, item: ParsedItemText, damage: RawProperties): boolean {
  const match = line.match(/^([A-Za-z][A-Za-z ()]*?):\s*(.*)$/)
  if (!match) return false
  const [key, value] = [match[1]!.toLowerCase(), match[2]!]
  const properties = item.properties
  const number = firstNumber(value)
  if (key.startsWith('quality')) item.quality = number
  else if (key === 'armour') properties.armour = number
  else if (key === 'evasion rating' || key === 'evasion') properties.evasion = number
  else if (key === 'energy shield') properties.energyShield = number
  else if (key === 'runic ward' || key === 'ward') properties.ward = number
  else if (key === 'block chance' || key === 'chance to block') properties.block = number
  else if (key === 'spirit') properties.spirit = number
  else if (key === 'critical hit chance') properties.critChance = number
  else if (key === 'attacks per second') properties.attacksPerSecond = number
  else if (key === 'reload time') properties.reloadTime = number
  else if (key === 'physical damage') damage.physical += averageDamage(value)
  else if (/^(?:elemental|fire|cold|lightning) damage$/.test(key)) damage.elemental += averageDamage(value)
  else if (key === 'item level') item.itemLevel = number
  else if (key === 'requires') {
    item.requires = value.replace(/\s*\([^)]*\)/g, '').trim() || undefined
    item.requirements = readRequirements(value)
  } else if (key === 'sockets') item.sockets = value.split(/\s+/).filter(Boolean).length
  else if (key === 'limited to') item.limit = number
  else if (key === 'note') item.price = readPrice(value)
  else return /^(?:requirements|level|str|dex|int|strength|dexterity|intelligence|chaos damage|stack size|radius)$/.test(key)
  return true
}

interface TextLine {
  text: string
  /** Place in the whole text. */
  at: number
}

/** Collects the mods of one section. Neighbouring lines of one kind share a block, the stat list decides where a mod ends. */
function readMods(lines: TextLine[], item: ParsedItemText, affixes: { prefix?: string, suffix?: string }, places: ItemModLines[]) {
  let open: ItemTextMod | null = null
  let place: ItemModLines = { lines: [] }
  const add = (mod: ItemTextMod, header?: number): ItemModLines => {
    item.mods.push(mod)
    places.push({ ...(header === undefined ? {} : { header }), lines: [] })
    return places.at(-1)!
  }
  for (const { text: line, at } of lines) {
    const header = line.match(MOD_HEADER)
    if (header) {
      const label = header[1]!
      const type = label.replace(/"[^"]*"/, '').split(/\s[—–]\s/)[0]!
      const tier = label.match(/\(Tier: (\d+)\)/i)
      const increase = Number(label.match(MOD_INCREASE)?.[1] ?? 0)
      const affix = type.match(/\b(Prefix|Suffix) Modifier\b/i)?.[1]?.toLowerCase() as ItemTextMod['affix']
      open = { kind: modKind(type), marked: true, ...(tier ? { tier: Number(tier[1]) } : {}), ...(affix ? { affix } : {}), lines: [], ...(increase ? { increase, strengthened: [] } : {}) }
      place = add(open, at)
      const name = label.match(/"([^"]+)"/)?.[1]
      if (affix && name) affixes[affix] = name
      continue
    }
    if (REMINDER_LINE.test(line)) continue
    const suffix = line.match(MOD_SUFFIX)
    const raw = suffix ? line.slice(0, suffix.index) : line
    const text = cleanModLine(raw)
    if (!text) continue
    if (GRANTED_SKILL.test(text)) {
      // A header without a mod of its own belongs to the skill.
      const header = open && !open.lines.length ? place.header : undefined
      add({ kind: 'skill', marked: true, lines: [text] }, header).lines.push(at)
      continue
    }
    const kind: ItemModKind = suffix ? modKind(suffix[1]!) : open?.marked ? open.kind : 'explicit'
    const marked: boolean = Boolean(suffix) || Boolean(open?.marked)
    if (!open || open.kind !== kind || open.marked !== marked) {
      open = { kind, marked, lines: [] }
      place = add(open)
    }
    open.lines.push(text)
    place.lines.push(at)
    if (open.increase) open.strengthened!.push(cleanModLine(strengthenLine(raw, open.increase)))
  }
}

/** What belongs to the base type and not to a mod: sentences (mods have no full stop), when a charm is used, skills without a level. */
const DESCRIPTION_LINE = /\.$|^Used when |^Grants Skill: /i

/** Magic items show their affixes in one line with the base type: `Prime Heavy Belt of the Ox`. */
function magicBaseType(name: string, affixes: { prefix?: string, suffix?: string }, { mods, usage }: ParsedItemText, places: ItemModLines[]): string | undefined {
  // Without headers nobody knows what of it is an affix, unless nothing but descriptions is left.
  const isUnclear = mods.some(({ kind, marked, lines }, at) => AFFIX_KINDS.has(kind) && places[at]!.header === undefined
    && (marked || lines.some(line => !DESCRIPTION_LINE.test(line) && !usage.includes(line))))
  if (!affixes.prefix && !affixes.suffix && isUnclear) return undefined
  let base = name
  if (affixes.prefix && base.startsWith(`${affixes.prefix} `)) base = base.slice(affixes.prefix.length + 1)
  if (affixes.suffix && base.endsWith(` ${affixes.suffix}`)) base = base.slice(0, -affixes.suffix.length - 1)
  return base.trim() || undefined
}

/** Text of an item without the price somebody asks for it, which is nothing the item itself has. */
export function withoutItemPrice(text: string): string {
  const lines = text.replace(/\r/g, '').split('\n').filter(line => !/^\s*note\s*:/i.test(line))
  // The price has a section of its own, mostly the last one.
  while (lines.length && (!lines.at(-1)!.trim() || SEPARATOR.test(lines.at(-1)!.trim()))) lines.pop()
  return lines.join('\n').trim()
}

/** Reads the English item text the game copies with Ctrl+C. Older and shared texts can lack headers and roll ranges. */
export function parseItemText(input: string): ItemTextResult {
  const result = locateItemText(input)
  return result.ok ? { ok: true, item: result.item } : result
}

/** The same with the lines everything stands in. */
export function locateItemText(input: string): { ok: true, item: ParsedItemText, places: ItemTextLines } | { ok: false, problem: ItemTextProblem } {
  const text = input.slice(0, MAX_ITEM_TEXT_LENGTH)
  if (!text.trim()) return { ok: false, problem: 'empty' }
  const sections: TextLine[][] = [[]]
  text.split('\n').forEach((raw, at) => {
    const line = raw.replace(/\r/g, '').trim()
    if (SEPARATOR.test(line)) sections.push([])
    else if (line) sections.at(-1)!.push({ text: line, at })
  })
  const [first = [], ...rest] = sections
  const head = first.map(line => line.text)
  const rarityIndex = head.findIndex(line => /^Rarity:/i.test(line))
  if (rarityIndex < 0) {
    const looksLikeItem = rest.length > 0 && head.filter(line => /^[^:]{2,40}[:：]\s*\S/.test(line)).length >= 2
    return { ok: false, problem: looksLikeItem ? 'language' : 'unknown' }
  }
  const rarityText = head[rarityIndex]!.replace(/^Rarity:\s*/i, '').toLowerCase()
  const titleLines = first.slice(rarityIndex + 1).filter(line => !/^You cannot use this item/i.test(line.text))
  const nameLines = titleLines.map(line => line.text)
  if (!nameLines.length) return { ok: false, problem: 'unknown' }
  const places: ItemTextLines = { title: titleLines.at(-1)!.at, mods: [], properties: [], usage: [] }

  const item: ParsedItemText = {
    itemClass: head.find(line => /^Item Class:/i.test(line))?.replace(/^Item Class:\s*/i, '') ?? '',
    rarity: RARITIES.find(rarity => rarity === rarityText) ?? 'other',
    requirements: [],
    sockets: 0,
    corrupted: false,
    unidentified: false,
    properties: {},
    usage: [],
    mods: []
  }
  const isFlask = FLASK_CLASS.test(item.itemClass)
  const damage: RawProperties = { physical: 0, elemental: 0 }
  const affixes: { prefix?: string, suffix?: string } = {}
  const plain = (line: string) => line.replace(AUGMENTED, '')
  const readUsage = (line: string, at: number): boolean => {
    const text = plain(line)
    const isProperty = FLASK_PROPERTY.test(text)
    if (!FLASK_STATE.test(text) && !REMINDER_LINE.test(text)) {
      item.usage.push(text)
      if (isProperty) places.usage.push(at)
    }
    return isProperty
  }
  for (const section of rest) {
    // What a charm does stands between its values (`Grants Immunity to Freeze`). It also stays with the
    // mods, where lines without a header that no search knows count as description.
    const isUsage = isFlask && section.some(line => FLASK_PROPERTY.test(plain(line.text)))
    const lines = section.filter(({ text: line, at }) => {
      const flag = line.toLowerCase()
      if (flag === 'corrupted' || flag === 'twice corrupted') item.corrupted = true
      else if (flag === 'unidentified') item.unidentified = true
      else if (UNMODIFIABLE_FLAGS.has(flag)) item.unmodifiable = true
      else if (readProperty(line, item, damage)) places.properties.push(at)
      else return !FLAG_LINES.has(flag) && !(isUsage && readUsage(line, at))
      return false
    })
    readMods(lines, item, affixes, places.mods)
  }
  places.mods = places.mods.filter(({ lines }) => lines.length > 0)
  // Relics have a stat group of their own, without a difference between their mods.
  item.mods = item.mods.filter(mod => mod.lines.length > 0)
    .map(mod => item.itemClass === 'Relics' ? { ...mod, kind: 'relic' } : mod)

  const aps = item.properties.attacksPerSecond ?? 0
  if (aps > 0 && damage.physical > 0) item.properties.physicalDps = damage.physical * aps
  if (aps > 0 && damage.elemental > 0) item.properties.elementalDps = damage.elemental * aps

  const lastName = nameLines.at(-1)!.replace(NAME_PREFIX, '')
  if ((item.rarity === 'rare' || item.rarity === 'unique') && nameLines.length > 1) {
    item.name = nameLines[0]
    item.baseType = lastName
  } else {
    const isMagic = item.rarity === 'magic' && !item.unidentified
    item.baseType = isMagic ? magicBaseType(lastName, affixes, item, places.mods) : lastName
    if (isMagic) item.magicName = lastName
  }
  return { ok: true, item, places }
}
