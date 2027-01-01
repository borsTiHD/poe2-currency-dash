import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText, pastedImage, pastedText } from '~/utils/clipboard'

function stubDocument(execCommand: () => boolean) {
  const field = { style: {}, select: vi.fn(), remove: vi.fn(), value: '' }
  vi.stubGlobal('HTMLElement', Object)
  vi.stubGlobal('document', { createElement: () => field, body: { append: vi.fn() }, activeElement: null, execCommand })
  return field
}

afterEach(() => vi.unstubAllGlobals())

describe('copyText', () => {
  it('uses the clipboard API when available', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    expect(await copyText('Perfect Flux')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('Perfect Flux')
  })

  it('falls back to a selection without the API or its permission', async () => {
    const field = stubDocument(() => true)
    vi.stubGlobal('navigator', {})
    expect(await copyText('Chaos Orb')).toBe(true)
    expect(field.value).toBe('Chaos Orb')
    expect(field.remove).toHaveBeenCalledOnce()
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => {
      throw new Error('denied')
    } } })
    expect(await copyText('Divine Orb')).toBe(true)
    expect(field.value).toBe('Divine Orb')
  })

  it('reports a failure', async () => {
    stubDocument(() => false)
    vi.stubGlobal('navigator', {})
    expect(await copyText('x')).toBe(false)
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
