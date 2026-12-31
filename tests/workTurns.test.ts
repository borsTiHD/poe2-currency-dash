import { describe, expect, it } from 'vitest'
import { nextWorkTurn } from '~~/server/utils/workTurns'

describe('nextWorkTurn', () => {
  it('leaves rounds of the event loop between the blocks and takes turns between the jobs', async () => {
    let round = 0
    let done = false
    const countRounds = () => {
      round++
      if (!done) setImmediate(countRounds)
    }
    setImmediate(countRounds)
    const blocks: Array<[string, number]> = []
    const job = async (name: string, count: number) => {
      for (let i = 0; i < count; i++) {
        await nextWorkTurn()
        blocks.push([name, round])
      }
    }
    await Promise.all([job('a', 3), job('b', 3), job('c', 1)])
    done = true
    expect(blocks.map(([name]) => name).join('')).toBe('abcabab')
    for (const [index, [, at]] of blocks.entries()) {
      if (index) expect(at - blocks[index - 1]![1]).toBeGreaterThanOrEqual(5)
    }
  })

  it('starts again after a pause', async () => {
    await nextWorkTurn()
    await new Promise(resolve => setTimeout(resolve, 5))
    await expect(nextWorkTurn()).resolves.toBeUndefined()
  })
})
