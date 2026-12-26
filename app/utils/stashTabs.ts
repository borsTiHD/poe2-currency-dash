import { STASH_LAYOUT_IDS, type StashLayoutId } from '~/utils/stashLayouts'
import { parsePositions, portfolioKey, type PortfolioPosition } from '~/utils/portfolio'
import { samePrint } from '~/utils/stashScan'

/** Item of the portfolio a stack stands for. */
export type StashItem = Omit<PortfolioPosition, 'amount'>

/** What a tab held in its last screenshot. */
export interface StashTabRecord {
  at: number
  items: PortfolioPosition[]
}

export type StashTabRecords = Partial<Record<StashLayoutId, StashTabRecord>>

/** Icon of a free slot the visitor named once. */
export interface StashIcon {
  print: string
  item: StashItem
}

export interface StashStore {
  leagues: Record<string, StashTabRecords>
  icons: StashIcon[]
}

const MAX_ICONS = 200

export function emptyStashStore(): StashStore {
  return { leagues: {}, icons: [] }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** Reads the stored tabs; anything invalid is dropped. */
export function parseStashStore(raw: string | null): StashStore {
  const store = emptyStashStore()
  let parsed: unknown
  try {
    parsed = JSON.parse(raw ?? 'null')
  } catch {
    return store
  }
  if (!isRecord(parsed)) return store
  for (const [league, tabs] of Object.entries(isRecord(parsed.leagues) ? parsed.leagues : {})) {
    if (!isRecord(tabs)) continue
    const records: StashTabRecords = {}
    for (const id of STASH_LAYOUT_IDS) {
      const tab = tabs[id]
      if (isRecord(tab) && typeof tab.at === 'number' && Number.isFinite(tab.at)) records[id] = { at: tab.at, items: parsePositions(tab.items) }
    }
    if (Object.keys(records).length) store.leagues[league] = records
  }
  for (const icon of Array.isArray(parsed.icons) ? parsed.icons.slice(0, MAX_ICONS) : []) {
    if (!isRecord(icon) || typeof icon.print !== 'string' || !/^[\w+/]+=*$/.test(icon.print) || !isRecord(icon.item)) continue
    const [item] = parsePositions([{ ...icon.item, amount: 1 }])
    if (item) store.icons.push({ print: icon.print, item: withoutAmount(item) })
  }
  return store
}

export function withoutAmount({ amount: _amount, ...item }: PortfolioPosition): StashItem {
  return item
}

export function findIcon(icons: StashIcon[], print: string | undefined): StashItem | null {
  return print ? icons.find(icon => samePrint(icon.print, print))?.item ?? null : null
}

/** Adds icons, newest first; an icon named again gets the new item. */
export function learnIcons(icons: StashIcon[], learned: StashIcon[]): StashIcon[] {
  const known = icons.filter(icon => !learned.some(item => samePrint(item.print, icon.print)))
  return [...learned, ...known].slice(0, MAX_ICONS)
}

/** Amounts per item (`type:id`) in all tabs except one. */
export function amountsInOtherTabs(records: StashTabRecords, except: StashLayoutId): Map<string, number> {
  const amounts = new Map<string, number>()
  for (const id of STASH_LAYOUT_IDS) {
    if (id === except) continue
    for (const item of records[id]?.items ?? []) {
      const key = portfolioKey(item)
      amounts.set(key, (amounts.get(key) ?? 0) + item.amount)
    }
  }
  return amounts
}
