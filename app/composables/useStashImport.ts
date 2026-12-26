import type { ExchangeType } from '~~/shared/types/poe'
import { useExchanges, useItemList } from '~/composables/usePoeApi'
import { useItemPicker, type ItemPickerOption } from '~/composables/useItemPicker'
import { useStashTabs } from '~/composables/useStashTabs'
import { normalizeAmount, portfolioKey, type PortfolioPosition } from '~/utils/portfolio'
import { resolveLines } from '~/utils/rates'
import { applyStashChanges, buildStashRows, knownTabItems, slotKey, type StashChange, type StashImportRow } from '~/utils/stashImport'
import type { StashLayout, StashLayoutId } from '~/utils/stashLayouts'
import { amountsInOtherTabs, emptyStashStore, findIcon, type StashItem, type StashTabRecord } from '~/utils/stashTabs'
import { scanStash, STASH_REFERENCE_HEIGHT, type StashBox, type StashStack } from '~/utils/stashScan'

const MAX_IMAGE_PIXELS = 40_000_000

export type StashImportStatus = 'idle' | 'reading' | 'invalidImage' | 'notFound' | 'ready'

export interface StashImportEdit {
  selected?: boolean
  amount?: string
  /** Item chosen for a free slot (`type:id`). */
  itemKey?: string
}

export interface StashImportResult {
  positions: PortfolioPosition[]
  skipped: string[]
  changes: number
  tab: StashLayoutId
  /** Brings back the former content of the tab, for an undo together with the positions. */
  restoreTab: () => void
}

/** Part of the screenshot with one stack, so its number can be compared with what was read. */
function cutOut(source: HTMLCanvasElement, box: StashBox): string {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.round(box.size)
  canvas.getContext('2d')?.drawImage(source, box.x, box.y, box.size, box.size, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

/** Height of the screen in pixels, most likely also that of the game. */
function screenHeight(): number {
  return Math.round(window.screen.height * window.devicePixelRatio)
}

function normalizeName(name: string): string {
  return name.toLowerCase().replaceAll('’', '\'').trim()
}

/**
 * Reads a stash screenshot in the browser and compares it with the last one of the same tab; the picture is never
 * uploaded.
 */
export function useStashImport(league: Ref<string>, positions: Ref<PortfolioPosition[]>) {
  const status = ref<StashImportStatus>('idle')
  const scan = shallowRef<{ layout: StashLayout, stacks: StashStack[] } | null>(null)
  const cutOuts = shallowRef<Record<string, string>>({})
  const edits = ref<Record<string, StashImportEdit>>({})
  const tabs = useStashTabs()
  const store = shallowRef(emptyStashStore())
  let run = 0

  const ready = computed(() => status.value === 'ready')
  const listQuery = useItemList(league, ready)
  const listItems = computed(() => listQuery.currentData.value?.items ?? [])
  // The item list only covers recorded categories, the others of the tab are loaded with their prices.
  const missingTypes = computed<ExchangeType[]>(() => {
    if (!ready.value || listQuery.isLoading.value) return []
    const listed = new Set(listItems.value.map(item => item.type))
    return (scan.value?.layout.types ?? []).filter(type => !listed.has(type))
  })
  const exchangeQueries = useExchanges(league, missingTypes)
  const picker = useItemPicker(league)
  const optionByKey = computed(() => new Map(picker.options.value.map((option): [string, ItemPickerOption] => [option.value, option])))

  const itemByName = computed(() => {
    const lines = exchangeQueries.value.flatMap(({ data }) => data?.league === league.value ? resolveLines(data) : [])
    return new Map([...listItems.value, ...lines].map((entry): [string, StashItem] => [
      normalizeName(entry.name),
      { type: entry.type, id: entry.id, name: entry.name, ...(entry.image ? { image: entry.image } : {}) }
    ]))
  })
  const findItem = (name: string) => itemByName.value.get(normalizeName(name)) ?? null

  const loading = computed(() => status.value === 'reading' || (ready.value && (listQuery.isLoading.value || exchangeQueries.value.some(query => query.isLoading))))
  const record = computed<StashTabRecord | null>(() => (scan.value && store.value.leagues[league.value]?.[scan.value.layout.id]) || null)
  const elsewhere = computed(() => scan.value
    ? amountsInOtherTabs(store.value.leagues[league.value] ?? {}, scan.value.layout.id)
    : new Map<string, number>())
  const known = computed(() => scan.value
    ? knownTabItems(scan.value.layout, record.value?.items ?? null, positions.value, elsewhere.value, findItem)
    : [])
  const rows = computed<StashImportRow[]>(() => {
    if (!scan.value || loading.value || !itemByName.value.size) return []
    return buildStashRows(scan.value.layout, scan.value.stacks, known.value, findItem, print => findIcon(store.value.icons, print))
  })

  async function read(file: Blob) {
    const current = ++run
    status.value = 'reading'
    scan.value = null
    edits.value = {}
    let bitmap: ImageBitmap | null = null
    try {
      bitmap = await createImageBitmap(file)
    } catch {
      // not an image the browser can decode
    }
    if (current !== run) {
      bitmap?.close()
      return
    }
    if (!bitmap || bitmap.width * bitmap.height > MAX_IMAGE_PIXELS) {
      bitmap?.close()
      status.value = 'invalidImage'
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context?.drawImage(bitmap, 0, 0)
    bitmap.close()
    if (!context) {
      status.value = 'invalidImage'
      return
    }
    const result = scanStash(context.getImageData(0, 0, canvas.width, canvas.height), { gameHeights: [STASH_REFERENCE_HEIGHT, screenHeight()] })
    if (!result.ok) {
      status.value = 'notFound'
      return
    }
    store.value = tabs.read()
    cutOuts.value = Object.fromEntries(result.stacks.map(stack => [slotKey(stack.slot), cutOut(canvas, stack.box)]))
    scan.value = result
    status.value = 'ready'
  }

  function reset() {
    run++
    status.value = 'idle'
    scan.value = null
    cutOuts.value = {}
    edits.value = {}
  }

  function edit(row: StashImportRow, change: StashImportEdit) {
    edits.value = { ...edits.value, [row.key]: { ...edits.value[row.key], ...change } }
  }

  function amountOf(row: StashImportRow): string {
    return edits.value[row.key]?.amount ?? (row.count === null ? '' : String(row.count))
  }

  function itemKeyOf(row: StashImportRow): string | undefined {
    return edits.value[row.key]?.itemKey ?? (row.item ? portfolioKey(row.item) : undefined)
  }

  /** What accepting this row does; null when an item or a valid amount is missing. */
  function changeOf(row: StashImportRow): StashChange | null {
    const chosen = edits.value[row.key]?.itemKey
    const option = chosen ? optionByKey.value.get(chosen) : undefined
    const item = option
      ? { type: option.itemType, id: option.itemId, name: option.label, ...(option.image ? { image: option.image } : {}) }
      : row.item
    if (!item) return null
    if (!row.slot) return { item, amount: 0 }
    const amount = normalizeAmount(amountOf(row))
    return amount === null ? null : { item, amount }
  }

  function isSelected(row: StashImportRow): boolean {
    return changeOf(row) !== null && (edits.value[row.key]?.selected ?? true)
  }

  /** Difference to the last known content of the tab, following the edited amount. */
  function deltaOf(row: StashImportRow): number | null {
    const change = changeOf(row)
    return change ? change.amount - row.previous : null
  }

  const selectedRows = computed(() => rows.value.filter(isSelected))

  function preview() {
    const changes = selectedRows.value.map(changeOf).filter((change): change is StashChange => change !== null)
    return applyStashChanges(positions.value, known.value, changes, elsewhere.value)
  }

  /** Positions of the portfolio that get another amount, are added or removed. */
  const changeCount = computed(() => {
    const before = new Map(positions.value.map(position => [portfolioKey(position), position.amount]))
    const after = new Map(preview().positions.map(position => [portfolioKey(position), position.amount]))
    return [...new Set([...before.keys(), ...after.keys()])].filter(key => before.get(key) !== after.get(key)).length
  })

  function apply(): StashImportResult | null {
    if (!scan.value) return null
    const { positions: next, items, skipped } = preview()
    const [target, tab, changes] = [league.value, scan.value.layout.id, changeCount.value]
    tabs.saveIcons(selectedRows.value.flatMap((row) => {
      const item = changeOf(row)?.item
      return row.print && item && edits.value[row.key]?.itemKey ? [{ print: row.print, item }] : []
    }))
    const former = tabs.saveTab(target, tab, { at: Date.now(), items })
    return { positions: next, skipped, changes, tab, restoreTab: () => tabs.saveTab(target, tab, former) }
  }

  return {
    status,
    layoutId: computed(() => scan.value?.layout.id ?? null),
    lastScanAt: computed(() => record.value?.at ?? null),
    rows,
    cutOuts,
    loading,
    pricesError: computed(() => ready.value && !loading.value && !itemByName.value.size),
    picker,
    selectedCount: computed(() => selectedRows.value.length),
    changeCount,
    read,
    reset,
    edit,
    amountOf,
    itemKeyOf,
    changeOf,
    deltaOf,
    isSelected,
    apply
  }
}
