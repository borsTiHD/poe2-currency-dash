import { useExchange } from '~/composables/usePoeApi'
import { useItemPicker, type ItemPickerOption } from '~/composables/useItemPicker'
import { normalizeAmount, type PortfolioPosition } from '~/utils/portfolio'
import { resolveLines } from '~/utils/rates'
import { applyStashChanges, buildStashRows, slotKey, type StashChange, type StashImportRow } from '~/utils/stashImport'
import type { StashLayout } from '~/utils/stashLayouts'
import { scanStash, type StashBox, type StashStack } from '~/utils/stashScan'

const MAX_IMAGE_PIXELS = 40_000_000

export type StashImportStatus = 'idle' | 'reading' | 'invalidImage' | 'notFound' | 'ready'

export interface StashImportEdit {
  selected?: boolean
  amount?: string
  /** Item chosen for a free slot (`type:id`). */
  itemKey?: string
}

/** Part of the screenshot with one stack, so its number can be compared with what was read. */
function cutOut(source: HTMLCanvasElement, box: StashBox): string {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.round(box.size)
  canvas.getContext('2d')?.drawImage(source, box.x, box.y, box.size, box.size, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

/** Reads a stash screenshot in the browser and prepares the changes for the portfolio; the picture is never uploaded. */
export function useStashImport(league: Ref<string>, positions: Ref<PortfolioPosition[]>) {
  const status = ref<StashImportStatus>('idle')
  const scan = shallowRef<{ layout: StashLayout, stacks: StashStack[] } | null>(null)
  const cutOuts = shallowRef<Record<string, string>>({})
  const edits = ref<Record<string, StashImportEdit>>({})
  let run = 0

  const exchangeQuery = useExchange(league, ref('Currency' as const), computed(() => status.value === 'ready'))
  const picker = useItemPicker(league)
  const optionByKey = computed(() => new Map(picker.options.value.map((option): [string, ItemPickerOption] => [option.value, option])))

  const rows = computed<StashImportRow[]>(() => {
    const exchange = exchangeQuery.data.value
    if (!scan.value || !exchange || exchange.league !== league.value) return []
    return buildStashRows(scan.value.layout, scan.value.stacks, resolveLines(exchange), positions.value)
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
    const result = scanStash(context.getImageData(0, 0, canvas.width, canvas.height))
    if (!result.ok) {
      status.value = 'notFound'
      return
    }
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
    return edits.value[row.key]?.itemKey
  }

  /** What accepting this row does; null when an item or a valid amount is missing. */
  function changeOf(row: StashImportRow): StashChange | null {
    const option = row.kind === 'free' ? optionByKey.value.get(itemKeyOf(row) ?? '') : undefined
    const item = option
      ? { type: option.itemType, id: option.itemId, name: option.label, ...(option.image ? { image: option.image } : {}) }
      : row.item
    if (!item) return null
    if (row.kind === 'emptied') return { item, amount: null }
    const amount = normalizeAmount(amountOf(row))
    return amount === null ? null : { item, amount }
  }

  function isSelected(row: StashImportRow): boolean {
    return changeOf(row) !== null && (edits.value[row.key]?.selected ?? true)
  }

  const selectedRows = computed(() => rows.value.filter(isSelected))
  /** Selected rows that change something. */
  const changeCount = computed(() => selectedRows.value.filter((row) => {
    const change = changeOf(row)
    return row.kind === 'free' || change?.amount !== row.previous
  }).length)

  function apply() {
    const changes = selectedRows.value.map(changeOf).filter((change): change is StashChange => change !== null)
    return applyStashChanges(positions.value, changes)
  }

  return {
    status,
    rows,
    cutOuts,
    loading: computed(() => status.value === 'reading' || (status.value === 'ready' && exchangeQuery.isLoading.value)),
    pricesError: computed(() => status.value === 'ready' && exchangeQuery.isError.value),
    picker,
    changeCount,
    read,
    reset,
    edit,
    amountOf,
    itemKeyOf,
    changeOf,
    isSelected,
    apply
  }
}
