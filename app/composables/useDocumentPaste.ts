import { pastedImage, pastedText } from '~/utils/clipboard'

interface DocumentPasteOptions {
  /** Takes text, except what is pasted into a field. */
  text?: (text: string) => void
  /** Takes pictures, also while a field has the focus. */
  image?: (image: File) => void
  /** Off: the browser handles the paste as usual. */
  enabled?: MaybeRefOrGetter<boolean>
}

/** Takes what is pasted anywhere on the page while the component is mounted; everything else stays with the browser. */
export function useDocumentPaste({ text, image, enabled = true }: DocumentPasteOptions) {
  function onPaste(event: ClipboardEvent) {
    if (!toValue(enabled)) return
    const file = image && pastedImage(event)
    const content = text && !file ? pastedText(event) : null
    if (!file && !content) return
    event.preventDefault()
    if (file) image(file)
    else if (content) text?.(content)
  }

  onMounted(() => document.addEventListener('paste', onPaste))
  onBeforeUnmount(() => document.removeEventListener('paste', onPaste))
}
