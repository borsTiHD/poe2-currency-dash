import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { STASH_DIGITS } from '~/utils/stashDigits'
import { CURRENCY_LAYOUT, STASH_CELL_SIZE, type StashSlot } from '~/utils/stashLayouts'
import { scanStash, type PixelImage } from '~/utils/stashScan'
import { decodePng } from '../helpers/png'

const DIGIT_START = 6
const BACKGROUND = [28, 27, 25]
const ITEM = [30, 31, 56]

/** Draws a tab the way the game does: dark blue cells for items, brown ones for empty slots, white digits. */
function drawTab(counts: Map<StashSlot, number>, options: { x?: number, y?: number, width?: number, height?: number } = {}): PixelImage {
  const { x: left = 48, y: top = 60, width = 900, height = 900 } = options
  const data = new Uint8ClampedArray(width * height * 4)
  const set = (x: number, y: number, color: number[]) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    data.set([color[0]!, color[1]!, color[2]!, 255], (y * width + x) * 4)
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) set(x, y, BACKGROUND)
  for (const slot of CURRENCY_LAYOUT.slots) {
    const count = counts.get(slot)
    for (let y = 0; y < STASH_CELL_SIZE; y++) {
      for (let x = 0; x < STASH_CELL_SIZE; x++) {
        const icon = Math.hypot(x - 38, y - 38) < 24
        set(left + slot.x + x, top + slot.y + y, count === undefined ? [45, 40, 32] : icon ? [150, 90 + x, 60 + y] : ITEM)
      }
    }
    if (count === undefined) continue
    let at = left + slot.x + DIGIT_START
    for (const digit of String(count)) {
      const shape = STASH_DIGITS[Number(digit)]!
      shape.rows.forEach((row, y) => Array.from(row).forEach((level, x) => {
        if (level !== '.') set(at + x, top + slot.y + shape.top + y, Array(3).fill(Number(level) * 27))
      }))
      at += shape.rows[0]!.length + 1
    }
  }
  return { width, height, data }
}

function scale(image: PixelImage, factor: number): PixelImage {
  const [width, height] = [Math.round(image.width * factor), Math.round(image.height * factor)]
  const data = new Uint8ClampedArray(width * height * 4)
  const at = (x: number, y: number, channel: number) => image.data[(Math.min(image.height - 1, y) * image.width + Math.min(image.width - 1, x)) * 4 + channel]!
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [sx, sy] = [Math.max(0, (x + 0.5) / factor - 0.5), Math.max(0, (y + 0.5) / factor - 0.5)]
      const [x0, y0] = [Math.floor(sx), Math.floor(sy)]
      for (let channel = 0; channel < 4; channel++) {
        const upper = at(x0, y0, channel) * (1 - sx + x0) + at(x0 + 1, y0, channel) * (sx - x0)
        const lower = at(x0, y0 + 1, channel) * (1 - sx + x0) + at(x0 + 1, y0 + 1, channel) * (sx - x0)
        data[(y * width + x) * 4 + channel] = upper * (1 - sy + y0) + lower * (sy - y0)
      }
    }
  }
  return { width, height, data }
}

function readCounts(image: PixelImage) {
  const result = scanStash(image)
  return result.ok ? new Map(result.stacks.map(stack => [stack.slot, stack.count])) : null
}

const slots = CURRENCY_LAYOUT.slots
const sample = new Map(slots.filter((_, index) => index % 4 !== 3).map((slot, index) => [slot, [1, 27, 340, 5968, 12, 808, 4999, 65][index % 8]!]))

describe('scanStash', () => {
  it('reads every stack and leaves out empty slots', () => {
    const result = scanStash(drawTab(sample))
    expect(result.ok && new Map(result.stacks.map(stack => [stack.slot, stack.count]))).toEqual(sample)
    expect(result.ok && result.stacks.some(stack => stack.uncertain)).toBe(false)
  })

  it('finds the tab at any position and size', () => {
    expect(readCounts(drawTab(sample, { x: 500, y: 211, width: 1500, height: 1200 }))).toEqual(sample)
    expect(readCounts(scale(drawTab(sample), 1.5))).toEqual(sample)
    expect(readCounts(scale(drawTab(sample), 0.75))).toEqual(sample)
  })

  it('marks every number of a small picture as uncertain', () => {
    const result = scanStash(scale(drawTab(sample), 0.65))
    expect(result.ok && result.stacks.every(stack => stack.uncertain)).toBe(true)
  })

  it('does not take other pictures for the currency tab', () => {
    expect(scanStash({ width: 60, height: 60, data: new Uint8ClampedArray(60 * 60 * 4) }).ok).toBe(false)
    expect(scanStash(drawTab(new Map(Array.from(sample).slice(0, 3)))).ok).toBe(false)
    const grid = drawTab(new Map())
    for (let y = 0; y < 900; y++) {
      for (let x = 0; x < 900; x++) if (x % 75 > 4 && y % 75 > 4) grid.data.set([...ITEM, 255], (y * 900 + x) * 4)
    }
    expect(scanStash(grid).ok).toBe(false)
  })
})

/**
 * Real screenshots contain game art and stay out of the repository:
 * `TEST_STASH_SCREENSHOTS=<folder>` with PNG files and an `expected.json` (`{ "x:y": count }` per slot).
 */
const folder = process.env.TEST_STASH_SCREENSHOTS
describe.skipIf(!folder || !existsSync(join(folder, 'expected.json')))('real screenshots', () => {
  const files = folder ? readdirSync(folder).filter(file => file.endsWith('.png')) : []
  it.each(files)('%s', (file) => {
    const expected: unknown = JSON.parse(readFileSync(join(folder!, 'expected.json'), 'utf8'))
    const counts = readCounts(decodePng(readFileSync(join(folder!, file))))
    expect(counts && Object.fromEntries(Array.from(counts, ([slot, count]) => [`${slot.x}:${slot.y}`, count]))).toEqual(expected)
  })
})
