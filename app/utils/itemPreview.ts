import type { ModTierTable } from '~~/shared/utils/modTiers'
import { STAT_NUMBER, STAT_SCOPE_SUFFIX } from '~~/shared/utils/tradeStats'
import { itemClassOf, itemSlotKind } from './itemClasses'
import { emptyEditor, isActiveRow, modTotals, PROPERTIES, rowLimit, searchedStat, TOTAL_TEXTS, type EditorRowLabel, type ItemEditorRow, type ItemEditorState, type ItemTotalId, type RowSide } from './itemEditor'
import type { ItemModKind, ItemTextRarity, ParsedItemText } from './itemText'
import { modLadders, rowLadders, tierClassOf, tierOfValue } from './modTiers'
import type { MatchedMod, ModMatchResult } from './tradeStatMatch'

export interface ItemPreviewLine {
  /** Name in front of the text, for values of the item. */
  label?: string
  /** What the value or total is called in the editor (`itemEditor.filters.<value>`). */
  value?: EditorRowLabel
  text: string
  kind?: ItemModKind
  /** Tier of the shown value, 1 = best; missing when unknown or not certain. */
  tier?: number
  /** Number of sockets, on their line only; the item text does not say what is in which. */
  sockets?: number
  /** Keys of the editor rows the line belongs to: a mod can count for several totals. */
  rows?: string[]
  /** Part of the search; everything else is only there because the item has it. */
  active: boolean
  /** Found by the search of the visitor. */
  found?: boolean
  /** Names the shown value as a limit, see `withLimits`. */
  limit?: RowSide
  /** The limit on the other side, which the text does not show. */
  otherLimit?: { side: RowSide, value: number }
}

/** The item a search was made from. */
export interface PastedItem {
  item: ParsedItemText
  mods: ModMatchResult
}

/** An item as the game shows it, with the weakest values the search still accepts. */
export interface ItemPreview {
  rarity: Exclude<ItemTextRarity, 'other'>
  name?: string
  baseType?: string
  /** Magic items have their name and base type in one line. */
  magicName?: string
  /** Like in the game: one item, so `Body Armour`. */
  itemClass: string
  properties: ItemPreviewLine[]
  requirements: ItemPreviewLine[]
  /** Mods in the sections of the game: enchantments, runes, implicits, the rest. */
  mods: ItemPreviewLine[][]
  corrupted?: ItemPreviewLine
  /** The title was found by the search of the visitor. */
  titleFound?: boolean
}

/** The card is worded like the game, which this app reads in English only. */
export const VALUE_NAMES: Partial<Record<EditorRowLabel, string>> = {
  quality: 'Quality',
  ar: 'Armour',
  ev: 'Evasion Rating',
  es: 'Energy Shield',
  ward: 'Runic Ward',
  pdps: 'Physical DPS',
  edps: 'Elemental DPS',
  crit: 'Critical Hit Chance',
  aps: 'Attacks per Second',
  reload_time: 'Reload Time',
  block: 'Block chance',
  spirit: 'Spirit',
  ilvl: 'Item Level',
  sockets: 'Sockets'
}

const SECTIONS: ItemModKind[][] = [['enchant'], ['rune'], ['implicit'], ['skill', 'explicit', 'desecrated', 'fractured', 'crafted', 'relic']]
const SINGULAR_CLASSES: Record<string, string> = { Foci: 'Focus', Staves: 'Staff', Quarterstaves: 'Quarterstaff', Gloves: 'Gloves', Boots: 'Boots' }
/** A condition without a limit accepts every value. */
const ANY_VALUE = '#'

function round(value: number, decimals: number): number {
  const step = 10 ** decimals
  return Math.round(value * step) / step
}

/** Smallest value of the mod that quality strengthens to at least the given one; tiers only know this one. */
function withoutQuality({ value: own, baseValue, increase, decimals }: MatchedMod, value: number | undefined): number | undefined {
  if (value === undefined || !increase) return value
  if (value === own) return baseValue
  const step = 10 ** decimals
  // 1e-9: 8.88 * 100 is 888.0000000000001
  return Math.sign(value) * Math.ceil(Math.abs(value) * step * 100 / (100 + increase) - 1e-9) / step
}

/** Weakest value the search accepts for a row. */
function weakest(row: ItemEditorRow, looseness: number): number | undefined {
  return rowLimit(row, row.upperBound ? 'max' : 'min', looseness)
}

/** Writes other values into a mod; its fixed numbers and signs stay. */
function withValues(mod: MatchedMod, change: (value: number, at: number) => number | undefined): string {
  let at = 0
  return mod.text.replace(STAT_NUMBER, (token) => {
    if (!mod.rolls[at++]) return token
    const value = change(Math.abs(Number(token)), at)
    return token.replace(/\d+(?:\.\d+)?/, value === undefined ? ANY_VALUE : String(value))
  })
}

/** A mod of the stat list, which leaves out the plus sign and marks local mods. */
export function listedText(row: ItemEditorRow, looseness: number): string {
  const text = (row.text ?? '').replace(STAT_SCOPE_SUFFIX, '')
  const value = weakest(row, looseness)
  if (value === undefined) return text
  // "Adds # to #" is searched by its mean.
  if (text.split('#').length > 2) return `${text} (average ${value})`
  return (value > 0 && /^#%? to /.test(text) ? '+' : '') + text.replace('#', String(value))
}

/**
 * The mods of the pasted item, each scaled like the condition it belongs to. The limit of a total is shared by its mods
 * in the proportions of the item; rounding differences move on to the next one, so the mods add up to the limit.
 */
function pastedMods(state: ItemEditorState, item: ParsedItemText, mods: ModMatchResult, used: Set<string>, tiers: ModTierTable | null): ItemPreviewLine[] {
  const { itemClass } = item
  const tierClass = item.rarity === 'unique' ? undefined : itemClass
  const slot = itemSlotKind(itemClass)
  const rows = new Map(state.rows.map(row => [row.key, row]))
  const sums = new Map<ItemTotalId, number>()
  for (const mod of mods.matched) {
    for (const [id, share] of modTotals(mod, slot)) sums.set(id, (sums.get(id) ?? 0) + mod.value! * share)
  }
  const rest = new Map<ItemTotalId, number>()
  /** Row of a mod that is searched on its own, or together with others of the same stat. */
  const ownRow = (mod: MatchedMod, index: number): ItemEditorRow | undefined => {
    const row = rows.get(`mod.${index}`)
    if (row?.text === mod.text) return row
    const ids = searchedStat(mod, slot).ids.join()
    return state.rows.find(({ sources, origins, group }) => group === 'mod' && sources.includes(mod.text) && Object.values(origins ?? {}).some(entry => entry.join() === ids))
  }
  const repeatedRest = new Map<string, number>()

  const lines = mods.matched.map((mod, index): ItemPreviewLine => {
    const ladders = modLadders(mod, tierClass, tiers)
    // The tier of the item text belongs to the item's own value, a loosened one can be a tier below.
    const tierOf = (value: number | undefined) => tierOfValue(withoutQuality(mod, value), ladders, value === mod.value ? mod.tier : undefined)
    const own = ownRow(mod, index)
    const totals = modTotals(mod, slot)
    const line = {
      kind: mod.kind,
      text: mod.text,
      tier: tierOf(mod.value),
      rows: own ? [own.key] : totals.map(([id]) => `total.${id}`).filter(key => rows.has(key)),
      active: false
    }
    if (own) {
      used.add(own.key)
      if (!isActiveRow(own)) return line
      const limit = weakest(own, state.looseness)
      if (!own.hasValue) return { ...line, active: true }
      const isRepeated = own.sources.length > 1
      const value = isRepeated ? own.value : mod.value
      if (limit === undefined || !value) return { ...line, active: true, tier: undefined, text: withValues(mod, () => undefined) }
      const factor = Math.abs(limit / value)
      const shown: number[] = []
      const text = withValues(mod, (value, at) => {
        const key = `${own.key}.${at}`
        const exact = value * factor + (isRepeated ? repeatedRest.get(key) ?? 0 : 0)
        const rounded = Math.max(0, round(exact, mod.decimals))
        repeatedRest.set(key, exact - rounded)
        shown.push(rounded)
        return rounded
      })
      const ownLimit = factor === 1 ? mod.value : Math.sign(mod.value ?? 1) * shown.reduce((sum, entry) => sum + entry, 0) / shown.length
      return { ...line, active: true, tier: tierOf(isRepeated ? ownLimit : limit), text }
    }

    // A mod can count for several totals (fire and chaos resistance); it has to be good enough for all of them.
    let decisive: { id: ItemTotalId, share: number, factor?: number } | undefined
    for (const [id, share] of totals) {
      const row = rows.get(`total.${id}`)
      const sum = sums.get(id)!
      if (!row || !isActiveRow(row) || sum <= 0) continue
      used.add(row.key)
      const limit = weakest(row, state.looseness)
      const factor = limit === undefined ? undefined : limit / sum
      if (!decisive || (factor ?? -1) > (decisive.factor ?? -1)) decisive = { id, share, factor }
    }
    if (!decisive) return line
    const { id, share, factor } = decisive
    let shown: number | undefined
    const text = withValues(mod, (value) => {
      if (factor === undefined) return undefined
      const exact = value * factor + (rest.get(id) ?? 0) / share
      shown = Math.max(0, round(exact, mod.decimals))
      rest.set(id, (exact - shown) * share)
      return shown
    })
    return { ...line, active: true, tier: tierOf(shown), text }
  })
  return [...lines, ...mods.unmatched.map(mod => ({ kind: mod.kind, text: mod.text, active: false }))]
}

function itemValues(state: ItemEditorState, item?: ParsedItemText): { properties: ItemPreviewLine[], itemLevel: ItemPreviewLine[] } {
  const line = (label: EditorRowLabel, own: number | undefined, decimals = 0, percent = false): ItemPreviewLine[] => {
    const row = state.rows.find(entry => entry.label === label)
    const active = Boolean(row && isActiveRow(row))
    const value = active ? weakest(row!, state.looseness) : own
    if (value === undefined && !active) return []
    const text = value === undefined ? ANY_VALUE : String(round(value, decimals))
    return [{ label: VALUE_NAMES[label], value: label, text: `${label === 'quality' ? '+' : ''}${text}${percent ? '%' : ''}`, active, ...(row ? { rows: [row.key] } : {}), ...(label === 'sockets' && value !== undefined ? { sockets: value } : {}) }]
  }
  return {
    properties: [
      ...line('quality', item?.quality || undefined, 0, true),
      ...PROPERTIES.flatMap(({ id, read, decimals, percent }) => line(id, item?.properties[read] || undefined, decimals, percent)),
      ...line('sockets', item?.sockets || undefined)
    ],
    itemLevel: line('ilvl', item?.itemLevel)
  }
}

function singularClass(itemClass: string): string {
  return SINGULAR_CLASSES[itemClass] ?? itemClass.replace(/s$/, '')
}

/** `pasted` = the item the search was made from, as long as it is still known. */
export function buildItemPreview(state: ItemEditorState, pasted?: PastedItem, tiers: ModTierTable | null = null): ItemPreview {
  const item = pasted?.item
  const itemClass = item?.itemClass || itemClassOf(state.category) || ''
  const used = new Set<string>()
  const lines = pasted ? pastedMods(state, pasted.item, pasted.mods, used, tiers) : []
  for (const row of state.rows) {
    // Mods that were on the item are listed already; the others only belong to the search.
    if (used.has(row.key) || !isActiveRow(row)) continue
    const tier = tierOfValue(weakest(row, state.looseness), rowLadders(row, tierClassOf(state), tiers))
    if (row.group === 'mod') lines.push({ kind: row.origin ?? 'explicit', text: listedText(row, state.looseness), tier, rows: [row.key], active: true })
    if (row.group === 'total') {
      const value = weakest(row, state.looseness)
      lines.push({ kind: 'explicit', value: row.label, text: TOTAL_TEXTS[row.label as ItemTotalId].replace('#', value === undefined ? ANY_VALUE : String(value)), tier, rows: [row.key], active: true })
    }
  }

  const searched = state.rarity === 'any' || state.rarity === 'nonunique' ? undefined : state.rarity
  const own = item && item.rarity !== 'other' ? item.rarity : undefined
  const { properties, itemLevel } = itemValues(state, item)
  const corrupted = state.corrupted === 'yes' || (state.corrupted === 'any' && item?.corrupted)
  return {
    rarity: searched ?? own ?? 'rare',
    name: state.name.trim() || item?.name,
    baseType: state.baseType.trim() || item?.baseType,
    itemClass: singularClass(itemClass),
    properties,
    requirements: [...(item?.requires ? [{ label: 'Requires', text: item.requires, active: false }] : []), ...itemLevel],
    mods: SECTIONS.map(kinds => lines.filter(({ kind }) => kinds.includes(kind!))).filter(section => section.length > 0),
    corrupted: corrupted ? { text: 'Corrupted', active: state.corrupted === 'yes' } : undefined
  }
}

/** Skills without a level look like a description to the stat list. */
export const SKILL_LINE = /^Grants Skill: /i

/** The item itself, without a search: every line counts, with the values the game shows and the tiers they have. */
export function itemAsPreview(pasted: PastedItem, tiers: ModTierTable | null = null): ItemPreview {
  const active = (lines: ItemPreviewLine[]) => lines.map(line => ({ ...line, active: true }))
  // Like in the item text, skills come before the other mods.
  const skillsFirst = (lines: ItemPreviewLine[]) => [...lines].sort((a, b) => Number(b.kind === 'skill') - Number(a.kind === 'skill'))
  const { matched, unmatched, ignored } = pasted.mods
  const skills = ignored.filter(line => SKILL_LINE.test(line)).map(text => ({ kind: 'skill' as const, text }))
  const { magicName, usage, limit } = pasted.item
  const preview = buildItemPreview(emptyEditor(), { ...pasted, mods: { matched, unmatched: [...skills, ...unmatched], ignored } }, tiers)
  return {
    ...preview,
    magicName,
    properties: active([...preview.properties, ...usage.map(text => ({ text, active: true })), ...(limit ? [{ label: 'Limited to', text: String(limit), active: true }] : [])]),
    requirements: active(preview.requirements),
    mods: preview.mods.map(lines => active(skillsFirst(lines))),
    corrupted: preview.corrupted && { ...preview.corrupted, active: true }
  }
}

/** Card of a search that stands on its own: every line says whether its value is the least or the most that is wanted. */
export function withLimits(preview: ItemPreview, state: ItemEditorState): ItemPreview {
  const rows = new Map(state.rows.map(row => [row.key, row]))
  const limited = (lines: ItemPreviewLine[]) => lines.map((line): ItemPreviewLine => {
    const row = rows.get(line.rows?.[0] ?? '')
    if (!row || !line.active) return line
    const shown: RowSide = row.upperBound ? 'max' : 'min'
    const side: RowSide = row.upperBound ? 'min' : 'max'
    const value = rowLimit(row, side, state.looseness)
    return {
      ...line,
      ...(rowLimit(row, shown, state.looseness) === undefined ? {} : { limit: shown }),
      ...(value === undefined ? {} : { otherLimit: { side, value } })
    }
  })
  return { ...preview, properties: limited(preview.properties), requirements: limited(preview.requirements), mods: preview.mods.map(limited) }
}

/** All lines of the card in their sections, from top to bottom. */
export function previewSections({ properties, requirements, mods, corrupted }: ItemPreview): ItemPreviewLine[][] {
  return [properties, requirements, ...mods, corrupted ? [corrupted] : []].filter(section => section.length > 0)
}

export function hasUnsearched(preview: ItemPreview): boolean {
  return previewSections(preview).some(section => section.some(line => !line.active))
}

/** Only what the search asks for: also without name, base type and class, unless they are part of it. */
export function searchedPreview(preview: ItemPreview, state: ItemEditorState): ItemPreview {
  const searched = (lines: ItemPreviewLine[]) => lines.filter(line => line.active)
  const baseType = state.baseType.trim() || undefined
  return {
    ...preview,
    name: state.name.trim() || undefined,
    baseType,
    itemClass: baseType ? preview.itemClass : singularClass(itemClassOf(state.category) ?? ''),
    properties: searched(preview.properties),
    requirements: searched(preview.requirements),
    mods: preview.mods.map(searched).filter(section => section.length > 0),
    corrupted: preview.corrupted?.active ? preview.corrupted : undefined
  }
}
