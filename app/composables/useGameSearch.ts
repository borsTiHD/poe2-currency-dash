import { useTradeStats } from '~/composables/useTradeStats'
import { copyText } from '~/utils/clipboard'
import { buildGameSearch, GAME_SEARCH_MAX_LENGTH } from '~/utils/gameSearch'
import type { ItemEditorRow, ItemEditorState } from '~/utils/itemEditor'

/** What the text for the search field of the game does differently than the search it is made from. */
export interface GameSearchNote { id: string, text: string, names: string[] }

/** Text of a search for the search field of the game; `null` while the list of mods loads and when nothing can be searched there. */
export function useGameSearch(state: () => ItemEditorState | null) {
  const { t } = useI18n()
  const toast = useToast()
  const { data: list, load } = useTradeStats()
  onMounted(load)

  const search = computed(() => {
    const current = state()
    const found = current && list.value ? buildGameSearch(current, list.value.stats) : null
    return found?.text ? found : null
  })
  const nameOf = (row: ItemEditorRow) => row.label ? t(`itemEditor.filters.${row.label}`) : row.text ?? ''
  const notes = computed<GameSearchNote[]>(() => {
    if (!search.value) return []
    const { deviations, needsAll, rounded } = search.value
    return [
      ...deviations.map(({ kind, rows }) => ({ id: kind, text: t(`item.gameSearch.deviations.${kind}`), names: rows.map(nameOf) })),
      ...(needsAll ? [{ id: 'needsAll', text: t('item.gameSearch.needsAll'), names: [] }] : []),
      ...(rounded ? [{ id: 'rounded', text: t('item.gameSearch.rounded'), names: [] }] : [])
    ]
  })
  const lengthText = computed(() => search.value
    ? t(search.value.tooLong ? 'item.gameSearch.tooLong' : 'item.gameSearch.length', { length: search.value.text.length, max: GAME_SEARCH_MAX_LENGTH })
    : '')

  async function copy() {
    if (!search.value) return
    const copied = await copyText(search.value.text)
    toast.add(copied
      ? { title: t('item.gameSearch.copied'), description: t('item.gameSearch.copiedHelp'), color: 'success', icon: 'i-lucide-check' }
      : { title: t('item.gameSearch.copyFailed'), color: 'error', icon: 'i-lucide-circle-alert' })
  }

  return { search, notes, lengthText, copy }
}
