import { itemClassOf } from './itemClasses'
import {
  addRow,
  EDITOR_RARITIES,
  effectiveMinMatches,
  emptyEditor,
  isActiveRow,
  isStatRow,
  LABEL_ROWS,
  labelRow,
  MAX_EDITOR_STATS,
  rowLimit,
  statRow,
  withRowLimit,
  type EditorRarity,
  type ItemEditorRow,
  type ItemEditorState
} from './itemEditor'
import type { ItemModKind } from './itemText'
import type { TradeStat } from './tradeStatMatch'

/** Start of the part behind `#`, which the browser never sends to the server. */
const HASH_PREFIX = '#search&'
const MAX_TEXT_LENGTH = 100
const STAT_ID = /^[a-z]+\.[a-z0-9_|]+$/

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

/** The search as a link: selected rows with the limits as they are shown, without the item itself. */
export function editorToHash(state: ItemEditorState): string {
  const parts: string[] = []
  if (state.name.trim()) parts.push(`name=${escapeText(state.name)}`)
  if (state.baseType.trim()) parts.push(`base=${escapeText(state.baseType)}`)
  if (state.category) parts.push(`class=${state.category}`)
  if (state.rarity !== 'any') parts.push(`rarity=${state.rarity}`)
  if (state.corrupted !== 'any') parts.push(`corrupted=${state.corrupted}`)
  const matches = effectiveMinMatches(state)
  if (matches) parts.push(`match=${matches}`)
  for (const row of state.rows) {
    if (!isActiveRow(row)) continue
    const limits = (['min', 'max'] as const).map(side => rowLimit(row, side, state.looseness) ?? '')
    parts.push(`f=${[row.group === 'mod' ? row.ids.join(',') : row.key, ...limits].join(':').replace(/:+$/, '')}`)
  }
  return HASH_PREFIX + parts.join('&')
}

type StatsById = Map<string, { stat: TradeStat, origin: ItemModKind }>

function statsById(stats: TradeStat[]): StatsById {
  const byId: StatsById = new Map()
  for (const stat of stats) {
    for (const [origin, ids] of Object.entries(stat.origins) as Array<[ItemModKind, string[]]>) {
      for (const id of [ids.join(), ...ids]) if (!byId.has(id)) byId.set(id, { stat, origin })
    }
  }
  return byId
}

/** Finds the stat list entry of ids like `explicit.stat_1`; without a list the ids are kept as they are. */
function linkedMod(ids: string[], stats: StatsById | null, rows: ItemEditorRow[]): ItemEditorRow | null {
  if (!ids.every(id => STAT_ID.test(id) && (!stats || stats.has(id)))) return null
  const plain = { ...statRow({ text: ids.join(', '), origins: { explicit: ids }, aliases: [] }, rows), origin: undefined, origins: undefined }
  if (!stats) return plain
  const known = stats.get(ids.join())
  if (known) return statRow(known.stat, rows, known.origin)
  return { ...plain, text: stats.get(ids[0]!)!.stat.text }
}

/** `total.life:200` or `explicit.stat_1:10:20`. */
function addLinkedRow(state: ItemEditorState, value: string, stats: StatsById | null): ItemEditorState {
  const [id = '', min, max] = value.split(':')
  if (!id) return state
  const label = LABEL_ROW_OF.get(id)
  const row = label ? labelRow(label.group, label.label) : linkedMod(id.split(','), stats, state.rows)
  if (!row) return { ...state, unmatched: [...state.unmatched, id.slice(0, MAX_TEXT_LENGTH)] }
  if (isStatRow(row) && state.rows.filter(isStatRow).length >= MAX_EDITOR_STATS) return state
  const limited = withRowLimit(withRowLimit(row, 'min', number(min), state.looseness), 'max', number(max), state.looseness)
  return addRow(state, { ...limited, hasValue: row.hasValue || limited.min !== undefined || limited.max !== undefined })
}

export function editorFromHash(hash: string, stats: TradeStat[] | null): ItemEditorState | null {
  if (!isEditorHash(hash)) return null
  const byIds = stats && statsById(stats)
  let state = emptyEditor()
  for (const part of hash.slice(HASH_PREFIX.length).split('&')) {
    const at = part.indexOf('=')
    const field = part.slice(0, Math.max(0, at))
    const value = unescapeText(part.slice(at + 1))
    if (field === 'name') state.name = text(value)
    else if (field === 'base') state.baseType = text(value)
    else if (field === 'class') state.category = itemClassOf(value) ? value : ''
    else if (field === 'rarity') state.rarity = rarity(value, 'any')
    else if (field === 'corrupted') state.corrupted = value === 'yes' || value === 'no' ? value : 'any'
    else if (field === 'match') state.minMatches = Math.max(0, Math.trunc(number(value) ?? 0))
    else if (field === 'f') state = addLinkedRow(state, value, byIds)
  }
  return state
}
