import { useTradeStats } from '~/composables/useTradeStats'
import type { ItemEditorState } from '~/utils/itemEditor'
import { editorFromHash, editorToHash, linkedItemText, packedItemOf } from '~/utils/itemEditorLink'
import { MAX_ITEM_TEXT_LENGTH } from '~/utils/itemText'
import { packText, unpackText } from '~/utils/textPacking'

/** The item editor as the part of a link behind `#`, including the pasted item. */
export function useEditorLink() {
  const { load } = useTradeStats()
  let packed: { text: string, value: string | null } = { text: '', value: null }

  /** Asks for the state again after packing the item, which takes a moment. */
  async function editorLink(read: () => ItemEditorState | null): Promise<string> {
    const text = linkedItemText(read())
    if (text !== packed.text) packed = { text, value: text ? await packText(text) : null }
    const state = read()
    if (linkedItemText(state) !== packed.text) return editorLink(read)
    return state ? editorToHash(state, packed.value) : ''
  }

  async function openEditorLink(hash: string): Promise<ItemEditorState | null> {
    const [stats, itemText] = await Promise.all([load(), unpackText(packedItemOf(hash), MAX_ITEM_TEXT_LENGTH)])
    return editorFromHash(hash, stats, itemText)
  }

  return { editorLink, openEditorLink }
}
