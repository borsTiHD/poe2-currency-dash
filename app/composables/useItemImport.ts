import { useTradeStats } from '~/composables/useTradeStats'
import type { ItemEditorState } from '~/utils/itemEditor'
import type { PastedItem } from '~/utils/itemPreview'
import { MAX_ITEM_TEXT_LENGTH, parseItemText, type ItemTextProblem } from '~/utils/itemText'
import { editorFromTradeQuery, isTradeLink, readTradeLink, type TradeLinkImport, type TradeLinkProblem } from '~/utils/tradeLinkImport'
import { matchItemMods } from '~/utils/tradeStatMatch'

export type ItemImportProblem = Exclude<ItemTextProblem, 'empty'> | TradeLinkProblem

/** What a text contains: an item of the game with this text, or the search of a GGG Trade link. */
export type ItemImport
  = ({ kind: 'item', source: string } & PastedItem)
    | { kind: 'search', source: string, state: ItemEditorState }

export type ItemImportResult
  = { ok: true, found: ItemImport }
  /** Without a problem: nothing entered, overtaken by another text, or the stat list did not load (`failed`). */
    | { ok: false, problem?: ItemImportProblem }

/** Reads items copied in the game and links of GGG Trade, in the browser only. What happens with them is up to the caller. */
export function useItemImport() {
  const { failed, load } = useTradeStats()

  /** The last text that could be read; also for a text field and to try again. Changing it drops what is still loading. */
  const text = ref('')
  const problem = ref<ItemImportProblem | null>(null)
  /** What the last GGG Trade link asks for and the editor cannot. */
  const leftOut = ref<Omit<TradeLinkImport, 'state'> | null>(null)
  const loading = ref<string | null>(null)
  const reading = computed(() => loading.value !== null && loading.value === text.value)
  let latest = 0

  function fail(found?: ItemImportProblem): ItemImportResult {
    problem.value = found ?? null
    return { ok: false, problem: found }
  }

  /** Loads the stat list; `null` when it failed or another text came in the meantime. */
  async function statsFor(source: string, run: number) {
    problem.value = null
    loading.value = source
    const list = await load()
    if (run !== latest) return null
    loading.value = null
    return text.value === source ? list : null
  }

  async function readLink(source: string): Promise<ItemImportResult> {
    const run = ++latest
    text.value = source
    const link = await readTradeLink(source)
    if (run !== latest || text.value !== source) return { ok: false }
    if (!link.ok) return fail(link.problem)
    const list = await statsFor(source, run)
    if (!list) return { ok: false }
    const { state, ...rest } = editorFromTradeQuery(link.query, list.stats)
    leftOut.value = rest.skipped.length || rest.unselectedGroups ? rest : null
    return { ok: true, found: { kind: 'search', source, state } }
  }

  /** A text that is neither an item nor a link does not stop one that is still loading. */
  async function read(input: string): Promise<ItemImportResult> {
    const source = input.slice(0, MAX_ITEM_TEXT_LENGTH)
    if (isTradeLink(source)) return readLink(source)
    const parsed = parseItemText(source)
    if (!parsed.ok) return fail(parsed.problem === 'empty' ? undefined : parsed.problem)
    const run = ++latest
    text.value = source
    const list = await statsFor(source, run)
    if (!list) return { ok: false }
    leftOut.value = null
    return { ok: true, found: { kind: 'item', source, item: parsed.item, mods: matchItemMods(parsed.item, list.index) } }
  }

  function reset() {
    text.value = ''
    problem.value = null
    leftOut.value = null
  }

  return { text, problem, leftOut, reading, failed, read, reset }
}
