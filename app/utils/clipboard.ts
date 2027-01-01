function copyWithSelection(text: string): boolean {
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  field.style.position = 'fixed'
  field.style.opacity = '0'
  const focused = document.activeElement
  // An open dialog takes the focus back from the field at once, so the text is given here and not by the selection.
  let given = false
  const give = (event: ClipboardEvent) => {
    if (!event.clipboardData) return
    event.clipboardData.setData('text/plain', text)
    event.preventDefault()
    given = true
  }
  document.addEventListener('copy', give, { capture: true, once: true })
  document.body.append(field)
  field.select()
  try {
    return document.execCommand('copy') && given
  } catch {
    return false
  } finally {
    document.removeEventListener('copy', give, { capture: true })
    field.remove()
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  }
}

/** Copies text; the clipboard API is missing on plain http pages (e.g. in a home network), so a selection is the fallback. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Permission denied: try the fallback.
  }
  return copyWithSelection(text)
}

/** Fields that take pasted text themselves. */
function isTextField(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(?:INPUT|TEXTAREA)$/.test(target.tagName))
}

/** Text pasted on the page, but not into a field unless `alsoFromField` says it was not meant for it. */
export function pastedText({ target, clipboardData }: Pick<ClipboardEvent, 'target' | 'clipboardData'>, alsoFromField?: (text: string) => boolean): string | null {
  const text = clipboardData?.getData('text/plain')
  if (!text?.trim()) return null
  return isTextField(target) && !alsoFromField?.(text) ? null : text
}

/** First picture of the clipboard; fields only take text, so it does not matter where it was pasted. */
export function pastedImage({ clipboardData }: Pick<ClipboardEvent, 'clipboardData'>): File | null {
  return Array.from(clipboardData?.files ?? []).find(file => file.type.startsWith('image/')) ?? null
}
