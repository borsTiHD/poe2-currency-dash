import { describe, expect, it } from 'vitest'
import { sharedSetHash } from '~/utils/gearShare'
import { EXAMPLE_HASH, isDataHash } from '~/utils/hashData'
import { emptyEditor } from '~/utils/itemEditor'
import { editorToHash } from '~/utils/itemEditorLink'
import { gearOf } from './gearSets'

describe('data behind #', () => {
  it('is told from the id of an element', async () => {
    const shared = await sharedSetHash(gearOf({}))
    expect(shared.ok && isDataHash(shared.hash)).toBe(true)
    expect(isDataHash(editorToHash({ ...emptyEditor(), baseType: 'Heavy Belt' }))).toBe(true)
    expect(isDataHash(EXAMPLE_HASH)).toBe(true)
    for (const hash of ['', '#examples', '#converted', '#search', '#settings']) expect(isDataHash(hash)).toBe(false)
  })
})
