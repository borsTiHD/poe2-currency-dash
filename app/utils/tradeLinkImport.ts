import { isTradeStatId, MAX_TRADE_STATS, TRADE_EQUIPMENT_FILTERS, type TradeEquipmentFilter } from '~~/shared/utils/tradeQuery'
import { itemClassOf } from './itemClasses'
import { EDITOR_RARITIES, emptyEditor, isStatRow, labelRow, LABEL_ROWS, withRowLimits, type EditorRowGroup, type EditorRowLabel, type ItemEditorRow, type ItemEditorState } from './itemEditor'
import { linkedMod, statsById } from './itemEditorLink'
import { unpackText } from './textPacking'
import type { TradeStat } from './tradeStatMatch'

export type TradeLinkProblem = 'savedSearch' | 'otherGame' | 'brokenLink'
export type TradeLinkResult = { ok: true, query: Record<string, unknown> } | { ok: false, problem: TradeLinkProblem }

/** What a link asks for and the editor cannot. */
export type SkippedPart = 'status' | 'type' | 'values' | 'requirements' | 'endgame' | 'misc' | 'trade' | 'mods' | 'not'
export interface TradeLinkImport {
  state: ItemEditorState
  /** Names are GGG's own, in English. */
  skipped: Array<{ part: SkippedPart, names: string[] }>
  /** Mods of groups like "2 of 3" next to other conditions: listed, but not selected. */
  unselectedGroups: boolean
}

/** Everything of a link that did not make it into the editor. */
export type TradeLinkLeftOut = Omit<TradeLinkImport, 'state'>

/** `null` when the editor has all of it. */
export function leftOutOf({ skipped, unselectedGroups }: TradeLinkLeftOut): TradeLinkLeftOut | null {
  return skipped.length || unselectedGroups ? { skipped, unselectedGroups } : null
}

const TRADE_HOST = /(?:^|\.)pathofexile2?\.com$/
/** Far more than a search with every filter needs; links can come from anybody. */
const MAX_QUERY_LENGTH = 100_000
const MAX_NAME_LENGTH = 100

type Fields = Record<string, unknown>
const fieldsOf = (value: unknown): Fields => typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Fields : {}
const listOf = (value: unknown): Fields[] => Array.isArray(value) ? value.map(fieldsOf) : []
const numberOf = (value: unknown): number | undefined => typeof value === 'number' && Number.isFinite(value) ? value : undefined
/** Plain, or `{ option, discriminator }` for names that exist more than once. */
const textOf = (value: unknown): string => {
  const text = typeof value === 'string' ? value : fieldsOf(value).option
  return typeof text === 'string' ? text.trim().slice(0, MAX_NAME_LENGTH) : ''
}

function tradeUrl(text: string): URL | null {
  const trimmed = text.trim()
  if (!trimmed || /\s/.test(trimmed)) return null
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
    return TRADE_HOST.test(url.hostname) && /^\/trade2?(?:\/|$)/.test(url.pathname) ? url : null
  } catch {
    return null
  }
}

export function isTradeLink(text: string): boolean {
  return tradeUrl(text) !== null
}

function parseQuery(json: string | null): TradeLinkResult {
  try {
    const parsed = fieldsOf(JSON.parse(json ?? ''))
    // `?q=` links hold the whole request, the long ones only the query.
    const query = fieldsOf(parsed.query ?? parsed)
    if (Object.keys(query).length) return { ok: true, query }
  } catch {
    // Handled below.
  }
  return { ok: false, problem: 'brokenLink' }
}

/**
 * Reads the search of a GGG Trade link. Long links and `?q=` contain all of it, so nothing is requested. Short ones
 * (`/poe2/<league>/<id>`) only name a search that is stored at GGG, which answers neither this page nor visitors of
 * this server (see AGENTS.md).
 */
export async function readTradeLink(text: string): Promise<TradeLinkResult> {
  const url = tradeUrl(text)
  if (!url) return { ok: false, problem: 'brokenLink' }
  const [, , realm, , search] = url.pathname.split('/').filter(Boolean)
  if (realm !== 'poe2') return { ok: false, problem: 'otherGame' }
  const q = url.searchParams.get('q')
  if (q) return parseQuery(q.length > MAX_QUERY_LENGTH ? null : q)
  // Every gzip file starts with these bytes.
  if (search?.startsWith('H4s')) return parseQuery(await unpackText(search, MAX_QUERY_LENGTH, 'gzip'))
  return { ok: false, problem: search ? 'savedSearch' : 'brokenLink' }
}

const TOTAL_LABELS = new Map(LABEL_ROWS.filter(({ group }) => group === 'total').map(({ label }) => [labelRow('total', label).ids.join(), label]))
const FILTER_GROUPS: Record<string, SkippedPart> = {
  type_filters: 'type',
  equipment_filters: 'values',
  req_filters: 'requirements',
  map_filters: 'endgame',
  misc_filters: 'misc',
  trade_filters: 'trade'
}

/** `lvl ≤ 60`, `price: divine ≤ 5` */
function describeFilter(id: string, option: string, { min, max }: Fields): string {
  const name = [id.replace(/_/g, ' '), option].filter(Boolean).join(': ')
  return [name, numberOf(min) === undefined ? '' : `≥ ${min}`, numberOf(max) === undefined ? '' : `≤ ${max}`].filter(Boolean).join(' ')
}

interface LinkedStat { ids: string[], min?: number, max?: number, hasOption: boolean, selected: boolean }

function linkedStats(group: Fields): LinkedStat[] {
  return listOf(group.filters).map((filter) => {
    const value = fieldsOf(filter.value)
    return {
      ids: [String(filter.id ?? '')],
      min: numberOf(value.min),
      max: numberOf(value.max),
      hasOption: value.option !== undefined,
      selected: filter.disabled !== true && group.disabled !== true
    }
  })
}

/** Search of a GGG Trade link in the editor, with the limits as they are. */
export function editorFromTradeQuery(query: Record<string, unknown>, stats: TradeStat[]): TradeLinkImport {
  const byId = statsById(stats)
  const skipped = new Map<SkippedPart, string[]>()
  const skip = (part: SkippedPart, name: string) => skipped.set(part, [...skipped.get(part) ?? [], name])
  const rows: ItemEditorRow[] = []
  const state: ItemEditorState = { ...emptyEditor(), baseType: textOf(query.type), name: textOf(query.name) || textOf(query.term) }
  if (textOf(query.name) && textOf(query.term)) skip('type', textOf(query.term))
  // The page only looks for Instant Buyout, a tracked item has settings of its own for it.
  const status = textOf(query.status)
  if (status && status !== 'securable') skip('status', status)

  const addLabel = (group: EditorRowGroup, label: EditorRowLabel, { min, max }: Fields) => {
    if (numberOf(min) !== undefined || numberOf(max) !== undefined) rows.push(withRowLimits(labelRow(group, label), numberOf(min), numberOf(max), state.looseness))
  }
  for (const [groupId, value] of Object.entries(fieldsOf(query.filters))) {
    const group = fieldsOf(value)
    if (group.disabled === true) continue
    for (const [id, entry] of Object.entries(fieldsOf(group.filters))) {
      const filter = fieldsOf(entry)
      const option = textOf(filter.option)
      if (filter.disabled === true || !Object.keys(filter).length) continue
      if (groupId === 'type_filters' && id === 'category' && itemClassOf(option)) state.category = option
      else if (groupId === 'type_filters' && id === 'rarity' && EDITOR_RARITIES.some(rarity => rarity === option)) state.rarity = option as ItemEditorState['rarity']
      else if (groupId === 'type_filters' && (id === 'ilvl' || id === 'quality')) addLabel('item', id, filter)
      else if (groupId === 'equipment_filters' && id === 'rune_sockets') addLabel('item', 'sockets', filter)
      else if (groupId === 'equipment_filters' && TRADE_EQUIPMENT_FILTERS.includes(id as TradeEquipmentFilter)) addLabel('property', id as EditorRowLabel, filter)
      else if (groupId === 'misc_filters' && id === 'corrupted' && (option === 'true' || option === 'false')) state.corrupted = option === 'true' ? 'yes' : 'no'
      else if (option !== 'any') skip(FILTER_GROUPS[groupId] ?? 'misc', describeFilter(id, option, filter))
    }
  }
  // GGG only knows the exact names of uniques, the editor asks for them by this rarity.
  if (textOf(query.name) && state.rarity === 'any') state.rarity = 'unique'

  const nameOf = (ids: string[]) => byId.get(ids[0]!)?.stat.text ?? ids[0]!.replace(/^pseudo\.(?:pseudo_)?/, '').replace(/_/g, ' ').slice(0, MAX_NAME_LENGTH)
  const rowOf = (ids: string[]) => {
    const total = TOTAL_LABELS.get(ids.join())
    return total ? labelRow('total', total) : ids.every(isTradeStatId) ? linkedMod(ids, byId, rows) : null
  }
  const addStat = ({ ids, min, max, hasOption, selected }: LinkedStat) => {
    const row = rowOf(ids)
    const same = rows.findIndex(entry => isStatRow(entry) && entry.ids.join() === row?.ids.join())
    // A mod can be there twice with limits of its own, all of them count. Totals have one row each.
    const isRepeated = same >= 0 && selected && rows[same]!.selected
    if (!row || hasOption || rows.filter(isStatRow).length >= MAX_TRADE_STATS || (isRepeated && row.group === 'total')) {
      if (selected) skip('mods', nameOf(ids))
      return
    }
    const limited = { ...withRowLimits(row, min, max, state.looseness), selected }
    if (same < 0 || isRepeated) rows.push(limited)
    else if (selected) rows[same] = { ...limited, key: rows[same]!.key }
  }

  const groups = listOf(query.stats).map(group => ({ type: textOf(group.type) || 'and', value: fieldsOf(group.value), stats: linkedStats(group) }))
  const active = groups.filter(group => group.stats.some(stat => stat.selected))
  let unselectedGroups = false
  for (const group of groups) {
    const wanted = group.stats.filter(stat => stat.selected)
    if (group.type === 'not') {
      for (const stat of wanted) skip('not', nameOf(stat.ids))
      continue
    }
    const min = group.type === 'count' && group.value.max === undefined ? numberOf(group.value.min) : undefined
    const [first] = wanted
    const ids = wanted.flatMap(stat => stat.ids)
    // Several ids of one mod, as this app writes them itself.
    const isOneMod = min === 1 && ids.length > 1 && byId.get(ids.join())
      && wanted.every(stat => stat.min === first!.min && stat.max === first!.max && !stat.hasOption)
    if (isOneMod) {
      addStat({ ...first!, ids })
      continue
    }
    const isRequired = group.type === 'and' || (min !== undefined && min >= wanted.length)
    // The editor has one number for all of its mods.
    const isOnly = min !== undefined && min >= 1 && active.length === 1
    if (!isRequired && isOnly) state.minMatches = Math.trunc(min)
    const selectable = isRequired || isOnly
    if (!selectable && wanted.length) unselectedGroups = true
    for (const stat of group.stats) addStat(selectable ? stat : { ...stat, selected: false })
  }

  return { state: { ...state, rows }, skipped: [...skipped].map(([part, names]) => ({ part, names })), unselectedGroups }
}
