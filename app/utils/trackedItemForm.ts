import type { TrackedItemProfile } from '~~/shared/types/poe'
import { defaultTrackedItemRarity } from '~~/shared/utils/trackedItems'
import { itemClassOf } from './itemClasses'
import { addRow, editorToTradeParams, emptyEditor, isStatRow, labelRow, LABEL_ROWS, withRowLimits, type EditorRowGroup, type EditorRowLabel, type ItemEditorRow, type ItemEditorState } from './itemEditor'
import { linkedMod, plainModRow, statsById } from './itemEditorLink'
import type { TradeStat } from './tradeStatMatch'

/** Everything that is not part of the search, which is edited in the item editor. */
export interface TrackedItemFormState {
  id: string
  label: string
  instantBuyout: boolean
  onlineOnly: boolean
  enabled: boolean
}

export function trackedItemToForm(profile?: TrackedItemProfile): TrackedItemFormState {
  return {
    id: profile?.id ?? '',
    label: profile?.label ?? '',
    instantBuyout: profile?.instantBuyout ?? true,
    onlineOnly: profile?.onlineOnly ?? true,
    enabled: profile?.enabled ?? true
  }
}

const TOTAL_LABELS = new Map(LABEL_ROWS.filter(({ group }) => group === 'total').map(({ label }) => [labelRow('total', label).ids.join(), label]))

/** Search of a tracked item in the editor; without the stat list its mods keep the stored wording. */
export function trackedItemToEditor(profile: TrackedItemProfile, stats: TradeStat[] | null): ItemEditorState {
  const byId = stats && statsById(stats)
  let state: ItemEditorState = {
    ...emptyEditor(),
    baseType: profile.baseType ?? '',
    name: profile.name ?? profile.term ?? '',
    category: profile.category ?? '',
    rarity: profile.rarity ?? defaultTrackedItemRarity(profile),
    corrupted: profile.corrupted === undefined ? 'any' : profile.corrupted ? 'yes' : 'no',
    minMatches: profile.minMatches ?? 0
  }
  const add = (row: ItemEditorRow, min?: number, max?: number) => {
    const limited = withRowLimits(row, min, max, state.looseness)
    // A mod can be there twice with limits of its own, all of them count.
    state = row.group === 'mod' ? { ...state, rows: [...state.rows, limited] } : addRow(state, limited)
  }
  const addLabel = (group: EditorRowGroup, label: EditorRowLabel, min?: number, max?: number) => {
    if (min !== undefined || max !== undefined) add(labelRow(group, label), min, max)
  }

  for (const [id, range] of Object.entries(profile.equipment ?? {})) {
    if (id === 'rune_sockets') addLabel('item', 'sockets', range.min, range.max)
    else addLabel('property', id as EditorRowLabel, range.min, range.max)
  }
  for (const { ids, text, min, max } of profile.stats ?? []) {
    const total = TOTAL_LABELS.get(ids.join())
    // Ids GGG no longer lists stay visible with their wording instead of disappearing from the search.
    const known = byId ? linkedMod(ids, byId, state.rows) : null
    add(total ? labelRow('total', total) : known ?? plainModRow(ids, text ?? ids.join(', '), state.rows), min, max)
  }
  addLabel('item', 'ilvl', profile.minItemLevel, profile.maxItemLevel)
  addLabel('item', 'quality', profile.minQuality, profile.maxQuality)
  return state
}

/** `before` = the item as it was, whose name stays exact or free text as long as nobody changes it. */
export function toTrackedItem(state: ItemEditorState | null, form: TrackedItemFormState, before?: TrackedItemProfile): TrackedItemProfile {
  const { name, term, ...search } = state ? editorToTradeParams(state) : {}
  const itemName = name ?? term
  const sameName = before && itemName !== undefined && itemName === (before.name ?? before.term) && search.rarity === before.rarity
  return {
    ...search,
    ...(sameName ? { name: before.name, term: before.term } : { name, term }),
    id: form.id.trim(),
    label: form.label.trim() || undefined,
    instantBuyout: form.instantBuyout,
    onlineOnly: form.onlineOnly,
    enabled: form.enabled
  }
}

/** Start of a search by hand: mostly base types for crafting, where item level and quality count. */
export function emptyTrackedItem(): ItemEditorState {
  return { ...emptyEditor(), rarity: 'normal', rows: [labelRow('item', 'ilvl'), labelRow('item', 'quality')] }
}

/** A search without base type and name would only be known by its id. */
export function suggestTrackedItemLabel(state: ItemEditorState | null): string {
  if (!state || state.baseType.trim() || state.name.trim()) return ''
  const { name, baseType } = state.item ?? {}
  if (name && baseType) return `${name} (${baseType})`
  return name ?? baseType ?? itemClassOf(state.category) ?? ''
}

export function countTrackedFilters(profile: TrackedItemProfile): number {
  return (profile.stats?.length ?? 0) + Object.keys(profile.equipment ?? {}).length
}

export function hasStatRows(state: ItemEditorState | null): boolean {
  return state?.rows.some(row => row.selected && isStatRow(row)) ?? false
}
