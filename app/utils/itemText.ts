export type ItemTextRarity = 'normal' | 'magic' | 'rare' | 'unique' | 'other'
export type ItemModKind = 'explicit' | 'implicit' | 'enchant' | 'rune' | 'crafted' | 'fractured' | 'desecrated' | 'skill' | 'relic'

export interface ItemTextMod {
  kind: ItemModKind
  /** Whether the text named the mod (header or suffix); otherwise it may also be a description. */
  marked: boolean
  /** Tier named in the header, 1 = best. */
  tier?: number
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

export interface ParsedItemText {
  itemClass: string
  rarity: ItemTextRarity
  /** Own name of rare and unique items. */
  name?: string
  /** Missing for magic items whose affix names are not in the text. */
  baseType?: string
  itemLevel?: number
  quality?: number
  /** As in the text, e.g. `Level 65, 121 Str`. */
  requires?: string
  sockets: number
  corrupted: boolean
  unidentified: boolean
  properties: ItemTextProperties
  mods: ItemTextMod[]
}

export type ItemTextProblem = 'empty' | 'language' | 'unknown'
export type ItemTextResult = { ok: true, item: ParsedItemText } | { ok: false, problem: ItemTextProblem }

export const MAX_ITEM_TEXT_LENGTH = 10_000

const SEPARATOR = /^-{4,}$/
const MOD_HEADER = /^\{\s*(.*?)\s*\}$/
/** `{ Implicit Modifier — Life — 20% Increased }` */
const MOD_INCREASE = /\s[—–-]\s*(\d+(?:\.\d+)?)% Increased$/i
/** Value with the range it was rolled from. */
const ROLLED_VALUE = /(\d+(?:\.\d+)?)(\(-?\d+(?:\.\d+)?(?:\s*[-–]\s*-?\d+(?:\.\d+)?)?\))?/g
const UNSCALABLE = /\s+[—–-]\s+Unscalable Value$/i
const MOD_SUFFIX = /\s*\((rune|augment|implicit|enchant|crafted|fractured|desecrated)\)$/i
const REMINDER_LINE = /^\(.*\)$/
/** Skill of the base type or a mod; skills without a level are ordinary mods of unique items. */
const GRANTED_SKILL = /^Grants Skill: Level \d/i
const FLASK_CLASS = /(?:Flasks|Charms)$/
/** Values of flasks and charms that are written like mods, changed durations with a decimal comma: `over 11,70 Seconds`. */
const FLASK_PROPERTY = /^(?:Lasts [\d.,]+ Seconds?|Consumes \d+ of \d+ Charges on use|Currently has \d+ Charges?|Recovers [\d.,]+ (?:Life|Mana) over [\d.,]+ Seconds?)$/i
const NAME_PREFIX = /^(?:Superior|Exceptional)\s+/
const FLAG_LINES = new Set(['mirrored', 'split', 'sanctified', 'unmodifiable', 'fractured item', 'desecrated item'])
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

const decimalsIn = (text: string) => Math.max(0, ...Array.from(text.matchAll(/\.(\d+)/g), match => match[1]!.length))

/**
 * Values as the game shows them: rounded down to the decimals of the mod, of which a rolled value can have fewer than
 * its range (`7(7-7.9)`). Checked with listings of GGG Trade: 133 and 20 % are shown as 159, not 160.
 */
function strengthenLine(line: string, increase: number): string {
  if (UNSCALABLE.test(line)) return line
  return line.replace(ROLLED_VALUE, (rolled: string, value: string, range = '') => {
    const step = 10 ** decimalsIn(rolled)
    return `${Math.floor(Math.round(Number(value) * step) * (100 + increase) / 100) / step}${range}`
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
  else if (key === 'requires') item.requires = value.replace(/\s*\([^)]*\)/g, '').trim() || undefined
  else if (key === 'sockets') item.sockets = value.split(/\s+/).filter(Boolean).length
  else return /^(?:requirements|level|str|dex|int|strength|dexterity|intelligence|note|chaos damage|stack size|limited to|radius)$/.test(key)
  return true
}

/** Collects the mods of one section. Neighbouring lines of one kind share a block, the stat list decides where a mod ends. */
function readMods(lines: string[], item: ParsedItemText, affixes: { prefix?: string, suffix?: string }) {
  let open: ItemTextMod | null = null
  for (const line of lines) {
    const header = line.match(MOD_HEADER)
    if (header) {
      const label = header[1]!
      const type = label.replace(/"[^"]*"/, '').split(/\s[—–]\s/)[0]!
      const tier = label.match(/\(Tier: (\d+)\)/i)
      const increase = Number(label.match(MOD_INCREASE)?.[1] ?? 0)
      open = { kind: modKind(type), marked: true, ...(tier ? { tier: Number(tier[1]) } : {}), lines: [], ...(increase ? { increase, strengthened: [] } : {}) }
      item.mods.push(open)
      const affix = label.match(/\b(Prefix|Suffix) Modifier\s+"([^"]+)"/i)
      if (affix) affixes[affix[1]!.toLowerCase() as 'prefix' | 'suffix'] = affix[2]
      continue
    }
    if (REMINDER_LINE.test(line)) continue
    const suffix = line.match(MOD_SUFFIX)
    const raw = suffix ? line.slice(0, suffix.index) : line
    const text = cleanModLine(raw)
    if (!text) continue
    if (GRANTED_SKILL.test(text)) {
      item.mods.push({ kind: 'skill', marked: true, lines: [text] })
      continue
    }
    const kind: ItemModKind = suffix ? modKind(suffix[1]!) : open?.marked ? open.kind : 'explicit'
    const marked: boolean = Boolean(suffix) || Boolean(open?.marked)
    if (!open || open.kind !== kind || open.marked !== marked) {
      open = { kind, marked, lines: [] }
      item.mods.push(open)
    }
    open.lines.push(text)
    if (open.increase) open.strengthened!.push(cleanModLine(strengthenLine(raw, open.increase)))
  }
}

/** Magic items show their affixes in one line with the base type: `Prime Heavy Belt of the Ox`. */
function magicBaseType(name: string, affixes: { prefix?: string, suffix?: string }): string | undefined {
  if (!affixes.prefix && !affixes.suffix) return undefined
  let base = name
  if (affixes.prefix && base.startsWith(`${affixes.prefix} `)) base = base.slice(affixes.prefix.length + 1)
  if (affixes.suffix && base.endsWith(` ${affixes.suffix}`)) base = base.slice(0, -affixes.suffix.length - 1)
  return base.trim() || undefined
}

/** Reads the English item text the game copies with Ctrl+C. Older and shared texts can lack headers and roll ranges. */
export function parseItemText(input: string): ItemTextResult {
  const text = input.slice(0, MAX_ITEM_TEXT_LENGTH).replace(/\r/g, '').trim()
  if (!text) return { ok: false, problem: 'empty' }
  const sections: string[][] = [[]]
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (SEPARATOR.test(line)) sections.push([])
    else if (line) sections.at(-1)!.push(line)
  }
  const [head = [], ...rest] = sections
  const rarityIndex = head.findIndex(line => /^Rarity:/i.test(line))
  if (rarityIndex < 0) {
    const looksLikeItem = rest.length > 0 && head.filter(line => /^[^:]{2,40}[:：]\s*\S/.test(line)).length >= 2
    return { ok: false, problem: looksLikeItem ? 'language' : 'unknown' }
  }
  const rarityText = head[rarityIndex]!.replace(/^Rarity:\s*/i, '').toLowerCase()
  const nameLines = head.slice(rarityIndex + 1).filter(line => !/^You cannot use this item/i.test(line))
  if (!nameLines.length) return { ok: false, problem: 'unknown' }

  const item: ParsedItemText = {
    itemClass: head.find(line => /^Item Class:/i.test(line))?.replace(/^Item Class:\s*/i, '') ?? '',
    rarity: RARITIES.find(rarity => rarity === rarityText) ?? 'other',
    sockets: 0,
    corrupted: false,
    unidentified: false,
    properties: {},
    mods: []
  }
  const isFlask = FLASK_CLASS.test(item.itemClass)
  const damage: RawProperties = { physical: 0, elemental: 0 }
  const affixes: { prefix?: string, suffix?: string } = {}
  for (const section of rest) {
    const lines = section.filter((line) => {
      const flag = line.toLowerCase()
      if (flag === 'corrupted' || flag === 'twice corrupted') item.corrupted = true
      else if (flag === 'unidentified') item.unidentified = true
      else return !FLAG_LINES.has(flag) && !readProperty(line, item, damage) && !(isFlask && FLASK_PROPERTY.test(line.replace(/ \(augmented\)/g, '')))
      return false
    })
    readMods(lines, item, affixes)
  }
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
    item.baseType = item.rarity === 'magic' && !item.unidentified ? magicBaseType(lastName, affixes) : lastName
  }
  return { ok: true, item }
}
