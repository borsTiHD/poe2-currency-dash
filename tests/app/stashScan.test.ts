import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { STASH_DIGITS } from '~/utils/stashDigits'
import { CURRENCY_LAYOUT, STASH_CELL_SIZE, STASH_LAYOUTS, type StashLayout, type StashSlot } from '~/utils/stashLayouts'
import { iconPrint, samePrint, scanStash, type PixelImage } from '~/utils/stashScan'
import { decodePng } from '../helpers/png'

const DIGIT_START = 6
const BACKGROUND = [28, 27, 25]
const FRAME = [92, 80, 60]
const EMPTY = [22, 20, 17]
const ITEM = [30, 31, 56]

/** Draws a tab the way the game does: framed cells, dark blue for items, nearly black for empty slots, white digits. */
function drawTab(counts: Map<StashSlot, number>, options: { layout?: StashLayout, x?: number, y?: number, width?: number, height?: number } = {}): PixelImage {
  const { layout = CURRENCY_LAYOUT, x: left = 48, y: top = 60, width = 900, height = 900 } = options
  const data = new Uint8ClampedArray(width * height * 4)
  const set = (x: number, y: number, [red, green, blue]: number[]) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const index = (y * width + x) * 4
    data[index] = red!
    data[index + 1] = green!
    data[index + 2] = blue!
    data[index + 3] = 255
  }
  set(0, 0, BACKGROUND)
  const pixels = new Uint32Array(data.buffer)
  pixels.fill(pixels[0]!)
  for (const slot of layout.slots) {
    const count = counts.get(slot)
    const cellHeight = slot.size ?? STASH_CELL_SIZE
    const cellWidth = slot.width ?? cellHeight
    for (let y = -4; y < cellHeight + 4; y++) {
      for (let x = -4; x < cellWidth + 4; x++) {
        const icon = Math.hypot(x - 38, y - 38) < 24
        const frame = x < 0 || y < 0 || x >= cellWidth || y >= cellHeight
        set(left + slot.x + x, top + slot.y + y, frame ? FRAME : count === undefined ? EMPTY : icon ? [150, 90 + x, 60 + y] : ITEM)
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

// Whole pictures are slow to draw and read while other tests run at the same time.
const IMAGE_TEST = { timeout: 30_000 }

describe('scanStash', IMAGE_TEST, () => {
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

  it.each(STASH_LAYOUTS.map(layout => [layout.id, layout] as const))('tells the tab %s from the others, however little is in it', (id, layout) => {
    const several = new Map(layout.slots.filter((_, index) => index % 5 === 1).map((slot, index) => [slot, index + 1]))
    const last = new Map([[layout.slots.at(-1)!, 7]])
    for (const counts of [several, last, new Map<StashSlot, number>()]) {
      const result = scanStash(drawTab(counts, { layout, height: 1000 }))
      expect(result.ok && result.layout.id).toBe(id)
      expect(result.ok && new Map(result.stacks.map(stack => [stack.slot, stack.count]))).toEqual(counts)
    }
  })

  it('does not take other pictures for a stash tab', () => {
    expect(scanStash({ width: 60, height: 60, data: new Uint8ClampedArray(60 * 60 * 4) }).ok).toBe(false)
    const unknown = { ...CURRENCY_LAYOUT, slots: CURRENCY_LAYOUT.slots.map((slot, index) => ({ ...slot, x: slot.x * 1.1 + index % 3 * 9 })) }
    for (const counts of [new Map(), new Map(unknown.slots.slice(0, 3).map(slot => [slot, 5])), new Map(unknown.slots.map(slot => [slot, 5]))]) {
      expect(scanStash(drawTab(counts, { layout: unknown, width: 1000 })).ok).toBe(false)
    }
    const grid = drawTab(new Map())
    for (let y = 0; y < 900; y++) {
      for (let x = 0; x < 900; x++) if (x % 75 > 4 && y % 75 > 4) grid.data.set([...ITEM, 255], (y * 900 + x) * 4)
    }
    expect(scanStash(grid).ok).toBe(false)
  })
})

describe('iconPrint', () => {
  it('recognizes the same icon with another amount', () => {
    const [first, second] = CURRENCY_LAYOUT.slots.filter(slot => slot.name === null)
    const result = scanStash(drawTab(new Map([[first!, 3], [second!, 58]])))
    const prints = result.ok ? result.stacks.map(stack => stack.print) : []
    expect(samePrint(prints[0]!, prints[1]!)).toBe(true)
    const empty = iconPrint(drawTab(new Map()), { x: 48, y: 60, size: STASH_CELL_SIZE })
    expect(samePrint(prints[0]!, empty)).toBe(false)
  })
})

describe('STASH_LAYOUTS', () => {
  it('names every item once per tab', () => {
    for (const { slots } of STASH_LAYOUTS) {
      const names = slots.flatMap(slot => slot.name ?? [])
      expect(new Set(names).size).toBe(names.length)
      expect(new Set(slots.map(slot => `${slot.x}:${slot.y}`)).size).toBe(slots.length)
    }
  })
})

/**
 * Real screenshots contain game art and stay out of the repository: `TEST_STASH_SCREENSHOTS=<folder>` with PNG files
 * and an `expected.json` (`{ "<file>": { "tab": "essence", "stacks": { "<item name or x:y of a free slot>": count } } }`).
 */
const folder = process.env.TEST_STASH_SCREENSHOTS
const expectedFile = folder ? join(folder, 'expected.json') : ''
const expected: Record<string, { tab: string, stacks: Record<string, number> }> = existsSync(expectedFile) ? JSON.parse(readFileSync(expectedFile, 'utf8')) : {}
describe.skipIf(!Object.keys(expected).length)('real screenshots', IMAGE_TEST, () => {
  it.each(Object.keys(expected))('%s', (file) => {
    const result = scanStash(decodePng(readFileSync(join(folder!, file))))
    expect(result.ok && {
      tab: result.layout.id,
      stacks: Object.fromEntries(result.stacks.map(({ slot, count }) => [slot.name ?? `${slot.x}:${slot.y}`, count]))
    }).toEqual(expected[file])
  })
})
