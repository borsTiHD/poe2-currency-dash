import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref, toValue } from 'vue'
import { useDocumentPaste } from '~/composables/useDocumentPaste'

class Element {
  constructor(readonly tagName: string, readonly isContentEditable = false) {}
}
const BODY = new Element('BODY')
const FIELD = new Element('INPUT')
const PICTURE = { type: 'image/png' }

const listeners = new Set<(event: unknown) => void>()
let unmount = () => {}

beforeEach(() => {
  listeners.clear()
  vi.stubGlobal('toValue', toValue)
  vi.stubGlobal('onMounted', (hook: () => void) => hook())
  vi.stubGlobal('onBeforeUnmount', (hook: () => void) => {
    unmount = hook
  })
  vi.stubGlobal('HTMLElement', Element)
  vi.stubGlobal('document', {
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener)
  })
})
afterEach(() => vi.unstubAllGlobals())

/** Whether the page took the content, so the browser does nothing with it. */
function paste(target: Element, { text = '', files = [] as unknown[] }) {
  const preventDefault = vi.fn()
  for (const listener of listeners) listener({ target, clipboardData: { getData: () => text, files }, preventDefault })
  return preventDefault.mock.calls.length > 0
}

describe('useDocumentPaste', () => {
  it('takes text, but not the one for a field', () => {
    const text = vi.fn()
    useDocumentPaste({ text })
    expect(paste(BODY, { text: 'Item Class: Rings' })).toBe(true)
    expect(paste(FIELD, { text: 'name' })).toBe(false)
    expect(paste(BODY, { files: [PICTURE] })).toBe(false)
    expect(text.mock.calls).toEqual([['Item Class: Rings']])
  })

  it('takes text from a field when it was not meant for it', () => {
    const text = vi.fn()
    useDocumentPaste({ text, alsoFromField: content => content.startsWith('Item Class:') })
    expect(paste(FIELD, { text: 'a note' })).toBe(false)
    expect(paste(FIELD, { text: 'Item Class: Rings' })).toBe(true)
    expect(text.mock.calls).toEqual([['Item Class: Rings']])
  })

  it('takes pictures everywhere and leaves text alone', () => {
    const image = vi.fn()
    useDocumentPaste({ image })
    expect(paste(FIELD, { files: [PICTURE] })).toBe(true)
    expect(paste(BODY, { text: 'text' })).toBe(false)
    expect(image.mock.calls).toEqual([[PICTURE]])
  })

  it('can be switched off and on, and ends with the component', () => {
    const text = vi.fn()
    const enabled = ref(false)
    useDocumentPaste({ text, enabled })
    expect(paste(BODY, { text: 'a' })).toBe(false)
    enabled.value = true
    expect(paste(BODY, { text: 'b' })).toBe(true)
    unmount()
    expect(paste(BODY, { text: 'c' })).toBe(false)
    expect(text.mock.calls).toEqual([['b']])
  })
})
