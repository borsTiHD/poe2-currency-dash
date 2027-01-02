import { describe, expect, it } from 'vitest'
import { splitColumns } from '~/utils/columns'

const split = (sizes: number[], count: number) => splitColumns(sizes, size => size, count)

describe('splitColumns', () => {
  it('keeps the order and about the same length', () => {
    expect(split([2, 2, 2, 2, 2, 2], 3)).toEqual([[2, 2], [2, 2], [2, 2]])
    expect(split([6, 1, 1, 4], 2)).toEqual([[6], [1, 1, 4]])
  })

  it('leaves out columns without anything', () => {
    expect(split([3], 3)).toEqual([[3]])
    expect(split([], 3)).toEqual([])
  })

  it('takes everything into a single column', () => {
    expect(split([5, 1, 2], 1)).toEqual([[5, 1, 2]])
  })
})
