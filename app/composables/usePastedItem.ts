import { useCopiedItem } from '~/composables/useCopiedItem'
import type { ItemEditorState } from '~/utils/itemEditor'

/** The item a search was made from, also one from a link; `null` without one or while the stat list is loading. */
export function usePastedItem(state: () => ItemEditorState | null) {
  return useCopiedItem(() => state()?.item?.source)
}
