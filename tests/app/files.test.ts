import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadTextFile, readTextFile, takeFile } from '~/utils/files'

afterEach(() => vi.unstubAllGlobals())

describe('files', () => {
  it('takes the chosen file and empties the field', () => {
    const file = new Blob(['{}'])
    const input = { files: [file], value: 'C:\\fakepath\\portfolio.json' }
    expect(takeFile({ target: input } as unknown as Event)).toBe(file)
    expect(input.value).toBe('')
    expect(takeFile({ target: { files: [], value: '' } } as unknown as Event)).toBeNull()
  })

  it('reads text up to the size limit, counted in bytes', async () => {
    expect(await readTextFile(new Blob(['abcd']), { maxBytes: 4 })).toBe('abcd')
    expect(await readTextFile(new Blob(['abcde']), { maxBytes: 4 })).toBeNull()
    expect(await readTextFile(new Blob(['äöü']), { maxBytes: 4 })).toBeNull()
  })

  it('reports a file that cannot be read', async () => {
    const file = { size: 1, text: () => Promise.reject(new Error('gone')) } as unknown as Blob
    expect(await readTextFile(file, { maxBytes: 4 })).toBeNull()
  })

  it('saves text under a name and releases its address', async () => {
    const link = { href: '', download: '', click: vi.fn() }
    vi.stubGlobal('document', { createElement: () => link })
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:1')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue()
    downloadTextFile('portfolio-standard.json', '{"a":1}')
    expect(link).toMatchObject({ href: 'blob:1', download: 'portfolio-standard.json' })
    expect(link.click).toHaveBeenCalledOnce()
    expect(revoke).toHaveBeenCalledWith('blob:1')
    const blob = create.mock.calls[0]![0] as Blob
    expect([blob.type, await blob.text()]).toEqual(['application/json', '{"a":1}'])
  })
})
