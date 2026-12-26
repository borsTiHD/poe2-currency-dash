import type { StashLayout, StashSlot } from '~/utils/stashLayouts'
import type { StashStack } from '~/utils/stashScan'
import { withoutAmount, type StashItem } from '~/utils/stashTabs'
import { portfolioKey, upsertPosition, type PortfolioPosition } from '~/utils/portfolio'

/** `more`/`less` compared with the last known content of the tab, `unknown` = free slot with an item nobody named yet. */
export type StashRowKind = 'more' | 'less' | 'same' | 'unknown'

export interface StashImportRow {
  key: string
  /** null: the item was in the tab before, but is not in the picture. */
  slot: StashSlot | null
  kind: StashRowKind
  name: string | null
  /** null: unknown item, or one without a price in this league. */
  item: StashItem | null
  previous: number
  count: number | null
  uncertain: boolean
  print?: string
}

export function slotKey(slot: StashSlot): string {
  return `${slot.x}:${slot.y}`
}

/**
 * Last known content of a tab. Before its first screenshot that is what the portfolio holds of the items with a fixed
 * slot, without what is known to lie in other tabs.
 */
export function knownTabItems(
  layout: StashLayout,
  recorded: PortfolioPosition[] | null,
  positions: PortfolioPosition[],
  elsewhere: Map<string, number>,
  findItem: (name: string) => StashItem | null
): PortfolioPosition[] {
  if (recorded) return recorded
  const fixed = new Set(layout.slots.flatMap((slot) => {
    const item = slot.name ? findItem(slot.name) : null
    return item ? [portfolioKey(item)] : []
  }))
  return positions
    .filter(position => fixed.has(portfolioKey(position)))
    .map(position => ({ ...position, amount: position.amount - (elsewhere.get(portfolioKey(position)) ?? 0) }))
    .filter(position => position.amount > 0)
}

/** Compares the stacks in the picture with the last known content of the tab. */
export function buildStashRows(
  layout: StashLayout,
  stacks: StashStack[],
  known: PortfolioPosition[],
  findItem: (name: string) => StashItem | null,
  findPrint: (print: string | undefined) => StashItem | null
): StashImportRow[] {
  const left = new Map(known.map(position => [portfolioKey(position), position]))
  const stackBySlot = new Map(stacks.map(stack => [slotKey(stack.slot), stack]))
  const rows: StashImportRow[] = []
  for (const slot of layout.slots) {
    const stack = stackBySlot.get(slotKey(slot))
    if (!stack) continue
    const item = slot.name ? findItem(slot.name) : findPrint(stack.print)
    const key = item ? portfolioKey(item) : null
    // Several stacks of one item: the first one is compared with the whole former amount.
    const previous = (key && left.get(key)?.amount) || 0
    if (key) left.delete(key)
    const kind = !slot.name && !item
      ? 'unknown'
      : stack.count === previous ? 'same' : (stack.count ?? Infinity) > previous ? 'more' : 'less'
    rows.push({ key: slotKey(slot), slot, kind, name: item?.name ?? slot.name, item, previous, count: stack.count, uncertain: stack.uncertain, print: stack.print })
  }
  for (const [key, position] of left) {
    const item = withoutAmount(position)
    rows.push({ key, slot: null, kind: 'less', name: item.name ?? item.id, item, previous: position.amount, count: 0, uncertain: false })
  }
  return rows
}

export interface StashChange {
  item: StashItem
  /** Amount in the tab now, 0 = no longer there. */
  amount: number
}

export interface StashUpdate {
  positions: PortfolioPosition[]
  /** New content of the tab. */
  items: PortfolioPosition[]
  /** Names over the portfolio limits. */
  skipped: string[]
}

/**
 * Applies the confirmed rows. The portfolio gets what lies in this tab plus what the other tabs held in their last
 * screenshot. Items of the tab without a change here (deselected) keep their former amount.
 */
export function applyStashChanges(
  positions: PortfolioPosition[],
  known: PortfolioPosition[],
  changes: StashChange[],
  elsewhere: Map<string, number>
): StashUpdate {
  const amounts = new Map<string, StashChange>()
  for (const { item, amount } of changes) {
    const key = portfolioKey(item)
    amounts.set(key, { item, amount: (amounts.get(key)?.amount ?? 0) + amount })
  }
  let next = positions
  const items = known.filter(item => !amounts.has(portfolioKey(item)))
  const skipped: string[] = []
  // Removals first, they make room below the limits.
  for (const [key, { item, amount }] of [...amounts].sort(([, a], [, b]) => a.amount - b.amount)) {
    const total = amount + (elsewhere.get(key) ?? 0)
    if (total <= 0) {
      next = next.filter(position => portfolioKey(position) !== key)
      continue
    }
    const { positions: updated, result } = upsertPosition(next, { ...item, amount: total })
    if (result !== 'added' && result !== 'updated') {
      skipped.push(item.name ?? item.id)
      continue
    }
    next = updated
    if (amount > 0) items.push({ ...item, amount })
  }
  return { positions: next, items, skipped }
}
