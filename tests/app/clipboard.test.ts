import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText, pastedImage, pastedText } from '~/utils/clipboard'

/** Page without the clipboard API. `copied` is what ends up in the clipboard; `allowed: false` = the browser refuses to copy. */
function stubDocument(allowed = true) {
  const page = { copied: '', field: { style: {}, select: vi.fn(), remove: vi.fn(), value: '' }, listeners: new Set<(event: ClipboardEvent) => void>() }
  vi.stubGlobal('HTMLElement', Object)
  vi.stubGlobal('document', {
    createElement: () => page.field,
    body: { append: vi.fn() },
    activeElement: null,
    addEventListener: (_: string, listener: (event: ClipboardEvent) => void) => page.listeners.add(listener),
    removeEventListener: (_: string, listener: (event: ClipboardEvent) => void) => page.listeners.delete(listener),
    // Nothing is selected, like in an open dialog that took the focus back.
    execCommand: () => {
      const event = { clipboardData: { setData: (_: string, text: string) => (page.copied = text) }, preventDefault: vi.fn() }
      if (allowed) for (const listener of page.listeners) listener(event as unknown as ClipboardEvent)
      return allowed
    }
  })
  return page
}

afterEach(() => vi.unstubAllGlobals())

describe('copyText', () => {
  it('uses the clipboard API when available', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    expect(await copyText('Perfect Flux')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('Perfect Flux')
  })

  it('copies without the API or its permission, also when a dialog keeps the focus', async () => {
    const page = stubDocument()
    vi.stubGlobal('navigator', {})
    expect(await copyText('Chaos Orb')).toBe(true)
    expect(page.copied).toBe('Chaos Orb')
    expect(page.field.remove).toHaveBeenCalledOnce()
    expect(page.listeners.size).toBe(0)
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => {
      throw new Error('denied')
    } } })
    expect(await copyText('Divine Orb')).toBe(true)
    expect(page.copied).toBe('Divine Orb')
  })

  it('reports a failure', async () => {
    const page = stubDocument(false)
    vi.stubGlobal('navigator', {})
    expect(await copyText('x')).toBe(false)
    expect(page.copied).toBe('')
    expect(page.listeners.size).toBe(0)
  })
})

describe('pasted content', () => {
  class Element {
    constructor(readonly tagName: string, readonly isContentEditable = false) {}
  }
  const paste = (target: Element, text: string, files: Array<{ type: string }> = []) =>
    ({ target, clipboardData: { getData: () => text, files } }) as unknown as ClipboardEvent
  const PICTURE = { type: 'image/png' }

  it('takes text from everywhere but a field', () => {
    vi.stubGlobal('HTMLElement', Element)
    expect(pastedText(paste(new Element('BODY'), ' Item Class: Rings '))).toBe(' Item Class: Rings ')
    expect(pastedText(paste(new Element('BODY'), ' \n'))).toBeNull()
    for (const field of [new Element('INPUT'), new Element('TEXTAREA'), new Element('DIV', true)]) expect(pastedText(paste(field, 'text'))).toBeNull()
  })

  it('takes the first picture, also from a field', () => {
    expect(pastedImage(paste(new Element('INPUT'), '', [{ type: 'text/plain' }, PICTURE]))).toBe(PICTURE)
    expect(pastedImage(paste(new Element('BODY'), 'text'))).toBeNull()
  })
})
