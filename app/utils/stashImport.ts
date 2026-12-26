import type { ExchangeType } from '~~/shared/types/poe'
import type { ResolvedLine } from '~/utils/rates'
import type { StashLayout, StashSlot } from '~/utils/stashLayouts'
import type { StashStack } from '~/utils/stashScan'
import { portfolioKey, upsertPosition, type PortfolioPosition } from '~/utils/portfolio'

/** Item of the portfolio a slot stands for. */
export type StashItem = Omit<PortfolioPosition, 'amount'>

export type StashRowKind = 'added' | 'changed' | 'same' | 'emptied' | 'free'

export interface StashImportRow {
  key: string
  slot: StashSlot
  kind: StashRowKind
  name: string | null
  /** null: free slot without a chosen item, or an item without a price in this league. */
  item: StashItem | null
  previous: number | null
  count: number | null
  uncertain: boolean
}

const LAYOUT_TYPE: Record<StashLayout['id'], ExchangeType> = { currency: 'Currency' }

export function slotKey(slot: StashSlot): string {
  return `${slot.x}:${slot.y}`
}

function normalizeName(name: string): string {
  return name.toLowerCase().replaceAll('’', '\'').trim()
}

/**
 * Compares the stacks read from a stash tab with the portfolio. Items with a fixed slot that is empty now are listed
 * as `emptied`; other positions of the portfolio are not touched, the tab says nothing about them.
 */
export function buildStashRows(
  layout: StashLayout,
  stacks: StashStack[],
  lines: ResolvedLine[],
  positions: PortfolioPosition[]
): StashImportRow[] {
  const type = LAYOUT_TYPE[layout.id]
  const lineByName = new Map(lines.map(line => [normalizeName(line.name), line]))
  const amounts = new Map(positions.map(position => [portfolioKey(position), position.amount]))
  const stackBySlot = new Map(stacks.map(stack => [slotKey(stack.slot), stack]))
  const rows: StashImportRow[] = []
  for (const slot of layout.slots) {
    const stack = stackBySlot.get(slotKey(slot))
    const line = slot.name ? lineByName.get(normalizeName(slot.name)) : undefined
    const item = line ? { type, id: line.id, name: line.name, ...(line.image ? { image: line.image } : {}) } : null
    const previous = item ? amounts.get(portfolioKey(item)) ?? null : null
    const base = { key: slotKey(slot), slot, name: line?.name ?? slot.name, item, previous }
    if (stack) {
      const kind = !slot.name ? 'free' : previous === null ? 'added' : previous === stack.count ? 'same' : 'changed'
      rows.push({ ...base, kind, count: stack.count, uncertain: stack.uncertain })
    } else if (previous !== null) {
      rows.push({ ...base, kind: 'emptied', count: null, uncertain: false })
    }
  }
  return rows
}

export interface StashChange {
  item: StashItem
  /** null removes the position. */
  amount: number | null
}

/** Applies the confirmed rows; several stacks of one item are added up. `skipped` = names over the portfolio limits. */
export function applyStashChanges(positions: PortfolioPosition[], changes: StashChange[]): { positions: PortfolioPosition[], skipped: string[] } {
  const amounts = new Map<string, { item: StashItem, amount: number }>()
  const removed = new Set<string>()
  for (const { item, amount } of changes) {
    const key = portfolioKey(item)
    if (amount === null) removed.add(key)
    else amounts.set(key, { item, amount: (amounts.get(key)?.amount ?? 0) + amount })
  }
  let next = positions.filter(position => !removed.has(portfolioKey(position)) || amounts.has(portfolioKey(position)))
  const skipped: string[] = []
  for (const { item, amount } of amounts.values()) {
    const { positions: updated, result } = upsertPosition(next, { ...item, amount })
    if (result === 'added' || result === 'updated') next = updated
    else skipped.push(item.name ?? item.id)
  }
  return { positions: next, skipped }
}
