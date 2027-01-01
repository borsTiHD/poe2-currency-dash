import type { TradeStatIndex } from '~~/shared/utils/tradeStats'
import { isTradeStatId, MAX_TRADE_STATS } from '~~/shared/utils/tradeQuery'
import { itemClassOf } from './itemClasses'
import {
  EDITOR_RARITIES,
  editorFromItem,
  effectiveMinMatches,
  emptyEditor,
  isActiveRow,
  isStatRow,
  itemSummary,
  LABEL_ROWS,
  labelRow,
  LOOSENESS_MAX,
  LOOSENESS_MIN,
  rowLimit,
  statRow,
  withRowLimit,
  withRowOrigin,
  type EditorRarity,
  type ItemEditorRow,
  type ItemEditorState,
  type RowSide
} from './itemEditor'
import { parseItemText, type ItemModKind, type ParsedItemText } from './itemText'
import { matchItemMods, type TradeStat } from './tradeStatMatch'

/** Start of the part behind `#`, which the browser never sends to the server. */
const HASH_PREFIX = '#search&'
const MAX_TEXT_LENGTH = 100
const SIDES: RowSide[] = ['min', 'max']

const LABEL_ROW_OF = new Map(LABEL_ROWS.map(({ group, label }) => [`${group}.${label}`, { group, label }]))

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, MAX_TEXT_LENGTH) : ''
}

function number(value: unknown): number | undefined {
  const parsed = text(value) ? Number(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : undefined
}

function rarity(value: unknown, fallback: EditorRarity): EditorRarity {
  return EDITOR_RARITIES.find(entry => entry === text(value).toLowerCase()) ?? fallback
}

/** Links of the former form: `?baseType=Heavy Belt&rarity=any&minItemLevel=82`. */
export function editorFromQuery(query: Record<string, unknown>): ItemEditorState | null {
  const state = { ...emptyEditor(), baseType: text(query.baseType), name: text(query.name), rarity: rarity(query.rarity, 'normal') }
  if (!state.baseType && !state.name) return null
  const rows = ([['ilvl', query.minItemLevel], ['quality', query.minQuality]] as const).flatMap(([label, value]) => {
    const min = number(value)
    return min === undefined ? [] : [{ ...labelRow('item', label), min }]
  })
  return { ...state, rows }
}

export function isEditorHash(hash: string): boolean {
  return hash.startsWith(HASH_PREFIX)
}

const escapeText = (value: string) => value.trim().replace(/[%&#=]/g, encodeURIComponent)

function unescapeText(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** Text of the pasted item for a link, without the note, which only says what its owner wants for it. */
export function linkedItemText(state: ItemEditorState | null): string {
  return state?.item?.source?.replace(/\r/g, '').replace(/^Note:.*$/m, '').trim() ?? ''
}

/** Packed item text of a link. */
export function packedItemOf(hash: string): string {
  return isEditorHash(hash) ? hash.slice(HASH_PREFIX.length).split('&').find(part => part.startsWith('item='))?.slice('item='.length) ?? '' : ''
}

/**
 * The whole editor as a link. Rows with the limits as they are shown: `f` = searched, `o` = not selected,
 * `h` = hidden (the sum of the resistances or its parts). `packedItem` is the packed text of the pasted item.
 */
export function editorToHash(state: ItemEditorState, packedItem?: string | null): string {
  const parts: string[] = []
  if (state.name.trim()) parts.push(`name=${escapeText(state.name)}`)
  if (state.baseType.trim()) parts.push(`base=${escapeText(state.baseType)}`)
  if (state.category) parts.push(`class=${state.category}`)
  if (state.rarity !== 'any') parts.push(`rarity=${state.rarity}`)
  if (state.corrupted !== 'any') parts.push(`corrupted=${state.corrupted}`)
  // In front of the rows, which are read with it.
  if (state.looseness !== 100) parts.push(`scale=${state.looseness}`)
  const matches = effectiveMinMatches(state)
  if (matches) parts.push(`match=${matches}`)
  for (const row of state.rows) {
    const field = row.hidden ? 'h' : isActiveRow(row) ? 'f' : 'o'
    const limits = SIDES.map(side => rowLimit(row, side, state.looseness) ?? '')
    parts.push(`${field}=${[row.group === 'mod' ? row.ids.join(',') : row.key, ...limits].join(':').replace(/:+$/, '')}`)
  }
  if (packedItem) parts.push(`item=${packedItem}`)
  return HASH_PREFIX + parts.join('&')
}

export type StatsById = Map<string, { stat: TradeStat, origin: ItemModKind }>

export function statsById(stats: TradeStat[]): StatsById {
  const byId: StatsById = new Map()
  for (const stat of stats) {
    for (const [origin, ids] of Object.entries(stat.origins) as Array<[ItemModKind, string[]]>) {
      for (const id of [ids.join(), ...ids]) if (!byId.has(id)) byId.set(id, { stat, origin })
    }
  }
  return byId
}

/** Mod that is only known by its ids. */
export function plainModRow(ids: string[], text: string, rows: ItemEditorRow[]): ItemEditorRow {
  return { ...statRow({ text, origins: { explicit: ids }, aliases: [] }, rows), origin: undefined, origins: undefined }
}

/** Finds the stat list entry of ids like `explicit.stat_1`; without a list the ids are kept as they are. */
export function linkedMod(ids: string[], stats: StatsById | null, rows: ItemEditorRow[]): ItemEditorRow | null {
  if (!ids.every(id => isTradeStatId(id) && (!stats || stats.has(id)))) return null
  if (!stats) return plainModRow(ids, ids.join(', '), rows)
  const known = stats.get(ids.join())
  if (known) return statRow(known.stat, rows, known.origin)
  return plainModRow(ids, stats.get(ids[0]!)!.stat.text, rows)
}

/** Row of the pasted item for an id of the link, also when another kind of the mod was chosen. */
function takeItemRow(id: string, itemRows: ItemEditorRow[]): ItemEditorRow | undefined {
  const at = itemRows.findIndex(row => row.key === id || row.ids.join() === id || Object.values(row.origins ?? {}).some(ids => ids.join() === id))
  if (at < 0) return undefined
  const row = itemRows.splice(at, 1)[0]!
  const origin = (Object.keys(row.origins ?? {}) as ItemModKind[]).find(kind => row.origins![kind]!.join() === id)
  return row.ids.join() === id || !origin ? row : withRowOrigin(row, origin)
}

/** `total.life:200` or `explicit.stat_1:10:20`. */
function addLinkedRow(state: ItemEditorState, field: string, value: string, stats: StatsById | null, itemRows: ItemEditorRow[]): ItemEditorState {
  const [id = '', ...limits] = value.split(':')
  if (!id) return state
  const label = LABEL_ROW_OF.get(id)
  const own = takeItemRow(id, itemRows)
  // The rows that are still to come keep their keys, by which the preview finds their mods.
  const row = own ?? (label ? labelRow(label.group, label.label) : linkedMod(id.split(','), stats, [...state.rows, ...itemRows]))
  if (!row) return { ...state, unmatched: [...state.unmatched, id.slice(0, MAX_TEXT_LENGTH)] }
  // A mod can be there twice with limits of its own, all of them count.
  if (!own && state.rows.some(entry => entry.key === row.key)) return state
  if (isStatRow(row) && state.rows.filter(entry => isStatRow(entry) && !entry.hidden).length >= MAX_TRADE_STATS) return state
  const hidden = field === 'h' && row.group === 'total'
  const limited = SIDES.reduce((entry, side, i) => {
    const limit = number(limits[i])
    // The value of the item is more exact than the rounded limit.
    return rowLimit(entry, side, state.looseness) === limit ? entry : withRowLimit(entry, side, limit, state.looseness)
  }, row)
  return {
    ...state,
    rows: [...state.rows, {
      ...limited,
      hasValue: row.hasValue || limited.min !== undefined || limited.max !== undefined,
      selected: hidden ? row.selected : field === 'f',
      hidden
    }]
  }
}

/** `itemText` = unpacked text of the pasted item, see `packedItemOf`. */
export function editorFromHash(hash: string, list: { stats: TradeStat[], index: TradeStatIndex } | null, itemText?: string | null): ItemEditorState | null {
  if (!isEditorHash(hash)) return null
  const byIds = list && statsById(list.stats)
  const parsed = itemText ? parseItemText(itemText) : null
  const item = parsed?.ok ? editorOfLinkedItem(parsed.item, itemText!, list?.index) : null
  const itemRows = [...item?.rows ?? []]
  let state: ItemEditorState = { ...emptyEditor(), item: item?.item, unmatched: item?.unmatched ?? [] }
  for (const part of hash.slice(HASH_PREFIX.length).split('&')) {
    const at = part.indexOf('=')
    const field = part.slice(0, Math.max(0, at))
    const value = unescapeText(part.slice(at + 1))
    if (field === 'name') state.name = text(value)
    else if (field === 'base') state.baseType = text(value)
    else if (field === 'class') state.category = itemClassOf(value) ? value : ''
    else if (field === 'rarity') state.rarity = rarity(value, 'any')
    else if (field === 'corrupted') state.corrupted = value === 'yes' || value === 'no' ? value : 'any'
    else if (field === 'scale') state.looseness = Math.min(LOOSENESS_MAX, Math.max(LOOSENESS_MIN, Math.round(number(value) ?? 100)))
    else if (field === 'match') state.minMatches = Math.max(0, Math.trunc(number(value) ?? 0))
    else if (field === 'f' || field === 'o' || field === 'h') state = addLinkedRow(state, field, value, byIds, itemRows)
  }
  return state
}

/** Without the list only the item itself is known, not its mods. */
function editorOfLinkedItem(item: ParsedItemText, source: string, index?: TradeStatIndex): Pick<ItemEditorState, 'item' | 'rows' | 'unmatched'> {
  return index ? editorFromItem(item, matchItemMods(item, index), source) : { item: itemSummary(item, source), rows: [], unmatched: [] }
}
