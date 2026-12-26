import { STASH_DIGITS, type DigitShape } from '~/utils/stashDigits'
import { CURRENCY_LAYOUT, STASH_CELL_SIZE, type StashLayout, type StashSlot } from '~/utils/stashLayouts'

/** Same shape as the browser's `ImageData` (RGBA). */
export interface PixelImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

export interface StashBox {
  x: number
  y: number
  size: number
}

export interface StashStack {
  slot: StashSlot
  box: StashBox
  /** null when the slot holds an item but its number cannot be read. */
  count: number | null
  /** The number was read, but at least one digit is not clear. */
  uncertain: boolean
}

export type StashScanResult = { ok: true, layout: StashLayout, scale: number, stacks: StashStack[] } | { ok: false }

interface Placement {
  x: number
  y: number
  scale: number
}

interface Cell {
  x: number
  y: number
  size: number
}

const MIN_CELL = 30
const MAX_CELL = 180
const MAX_CELLS = 400
/** Largest distance between a cell and its slot, as a share of the cell size. */
const POSITION_TOLERANCE = 0.05
const MIN_MATCHED_CELLS = 5
/** Share of the cells inside the tab area that have to lie on a slot of the layout. */
const MIN_EXPLAINED = 0.85

/** Slots with an item have a dark blue background, empty ones a brown or gray one. */
function isItemBackground(r: number, g: number, b: number): boolean {
  const other = Math.max(r, g)
  return b >= 30 && b <= 110 && b > 1.35 * other && b - other >= 12
}

/** Square areas with the background of an item: the filled cells of a stash tab or the inventory. */
export function findItemCells(image: PixelImage): Cell[] {
  const { width, height, data } = image
  const state = new Uint8Array(width * height)
  for (let i = 0; i < state.length; i++) {
    if (isItemBackground(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!)) state[i] = 1
  }
  const stack: number[] = []
  const cells: Cell[] = []
  const visit = (index: number) => {
    if (state[index] !== 1) return
    state[index] = 2
    stack.push(index)
  }
  for (let start = 0; start < state.length; start++) {
    if (state[start] !== 1) continue
    let [left, right, top, bottom] = [width, 0, height, 0]
    visit(start)
    while (stack.length) {
      const index = stack.pop()!
      const x = index % width
      const y = (index - x) / width
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      if (x > 0) visit(index - 1)
      if (x < width - 1) visit(index + 1)
      if (y > 0) visit(index - width)
      if (y < height - 1) visit(index + width)
    }
    const [w, h] = [right - left + 1, bottom - top + 1]
    const size = Math.max(w, h)
    if (Math.min(w, h) >= MIN_CELL && size <= MAX_CELL && Math.min(w, h) >= size * 0.93) cells.push({ x: left, y: top, size })
  }
  return cells
}

/** Pairs every slot that has a cell on it with that cell. */
function matchCells(cells: Cell[], layout: StashLayout, at: Placement): Array<[StashSlot, Cell]> {
  const tolerance = POSITION_TOLERANCE * STASH_CELL_SIZE * at.scale
  const pairs: Array<[StashSlot, Cell]> = []
  for (const slot of layout.slots) {
    const [x, y] = [at.x + slot.x * at.scale, at.y + slot.y * at.scale]
    const cell = cells.find(item => Math.abs(item.x - x) <= tolerance && Math.abs(item.y - y) <= tolerance)
    if (cell) pairs.push([slot, cell])
  }
  return pairs
}

/** Least squares fit of scale and position to the matched cells. */
function refinePlacement(pairs: Array<[StashSlot, Cell]>, fallback: Placement): Placement {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  const slotX = mean(pairs.map(([slot]) => slot.x))
  const slotY = mean(pairs.map(([slot]) => slot.y))
  const cellX = mean(pairs.map(([, cell]) => cell.x))
  const cellY = mean(pairs.map(([, cell]) => cell.y))
  let [cross, square] = [0, 0]
  for (const [slot, cell] of pairs) {
    cross += (slot.x - slotX) * (cell.x - cellX) + (slot.y - slotY) * (cell.y - cellY)
    square += (slot.x - slotX) ** 2 + (slot.y - slotY) ** 2
  }
  if (!square) return fallback
  const scale = cross / square
  return { scale, x: cellX - slotX * scale, y: cellY - slotY * scale }
}

/** Finds the tab in the picture by the arrangement of its filled cells; null when it does not fit or is ambiguous. */
export function locateLayout(cells: Cell[], layout: StashLayout): Placement | null {
  let best: { at: Placement, matched: number } | null = null
  let runnerUp = 0
  for (const anchor of cells.slice(0, MAX_CELLS)) {
    const scale = anchor.size / STASH_CELL_SIZE
    const similar = cells.filter(cell => Math.abs(cell.size - anchor.size) <= anchor.size * 0.05)
    if (similar.length < MIN_MATCHED_CELLS) continue
    for (const slot of layout.slots) {
      const start = { scale, x: anchor.x - slot.x * scale, y: anchor.y - slot.y * scale }
      const pairs = matchCells(similar, layout, start)
      if (pairs.length < MIN_MATCHED_CELLS) continue
      const at = refinePlacement(pairs, start)
      const matched = matchCells(similar, layout, at).length
      const same = best && Math.hypot(at.x - best.at.x, at.y - best.at.y) < STASH_CELL_SIZE * scale / 4
      if (!best || matched > best.matched) {
        if (best && !same) runnerUp = Math.max(runnerUp, best.matched)
        best = { at, matched }
      } else if (!same) {
        runnerUp = Math.max(runnerUp, matched)
      }
    }
  }
  if (!best || runnerUp >= best.matched) return null
  const { at, matched } = best
  const size = STASH_CELL_SIZE * at.scale
  const right = Math.max(...layout.slots.map(slot => slot.x)) * at.scale + at.x + size / 2
  const bottom = Math.max(...layout.slots.map(slot => slot.y)) * at.scale + at.y + size / 2
  const inside = cells.filter(cell => cell.size > size / 2
    && cell.x > at.x - size / 2 && cell.x < right && cell.y > at.y - size / 2 && cell.y < bottom)
  return matched >= inside.length * MIN_EXPLAINED ? at : null
}

const MIN_BACKGROUND_BLUE = 8
const BORDER = 5

/** Whether a slot holds an item, judged by the color of the edge around the icon. */
function isFilled(image: PixelImage, box: StashBox): boolean {
  const step = box.size / STASH_CELL_SIZE
  let [sum, count] = [0, 0]
  for (let row = 1; row < STASH_CELL_SIZE - 1; row++) {
    for (let column = 1; column < STASH_CELL_SIZE - 1; column++) {
      const inner = Math.min(row, column, STASH_CELL_SIZE - 1 - row, STASH_CELL_SIZE - 1 - column)
      if (inner >= BORDER) continue
      const x = Math.round(box.x + column * step)
      const y = Math.round(box.y + row * step)
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue
      const index = (y * image.width + x) * 4
      sum += image.data[index + 2]! - (image.data[index]! + image.data[index + 1]!) / 2
      count++
    }
  }
  return count > 0 && sum / count >= MIN_BACKGROUND_BLUE
}

const NUMBER_WIDTH = 66
const NUMBER_HEIGHT = 27
const FIRST_DIGIT = { from: 4, to: 10 }
/** Distance between the edges of two digits including their outlines. */
const DIGIT_GAP = { from: -2, to: 5 }
const MAX_DIGITS = 5
const MIN_DIGIT_SCORE = 0.72
/** From here on something like a digit follows the number, so it may be longer than what was read. */
const POSSIBLE_DIGIT_SCORE = 0.5
const CLEAR_DIGIT_SCORE = 0.85
const CLEAR_DIGIT_LEAD = 0.04
/** Smaller pictures (below about 1000 lines) do not show the digits clearly enough. */
const MIN_CLEAR_SCALE = 0.7

interface DigitPixels {
  digit: number
  top: number
  width: number
  /** x, y and level minus the average level of the digit. */
  pixels: Array<[number, number, number]>
  norm: number
}

function toPixels(shape: DigitShape): DigitPixels {
  const pixels: Array<[number, number, number]> = []
  shape.rows.forEach((row, y) => Array.from(row).forEach((level, x) => {
    if (level !== '.') pixels.push([x, y, Number(level)])
  }))
  const average = pixels.reduce((sum, [, , level]) => sum + level, 0) / pixels.length
  for (const pixel of pixels) pixel[2] -= average
  return {
    digit: shape.digit,
    top: shape.top,
    width: shape.rows[0]!.length,
    pixels,
    norm: Math.sqrt(pixels.reduce((sum, [, , level]) => sum + level ** 2, 0))
  }
}

const DIGITS = STASH_DIGITS.map(toPixels)

/** Whiteness (darkest color channel) of the area with the number, scaled to the size of the digit shapes. */
function sampleNumber(image: PixelImage, box: StashBox, shiftX: number, shiftY: number): Float32Array {
  const step = box.size / STASH_CELL_SIZE
  const out = new Float32Array(NUMBER_WIDTH * NUMBER_HEIGHT)
  const at = (x: number, y: number) => {
    const index = (Math.min(image.height - 1, Math.max(0, y)) * image.width + Math.min(image.width - 1, Math.max(0, x))) * 4
    return Math.min(image.data[index]!, image.data[index + 1]!, image.data[index + 2]!)
  }
  const bilinear = (x: number, y: number) => {
    const [left, top] = [Math.floor(x), Math.floor(y)]
    const [fx, fy] = [x - left, y - top]
    return (at(left, top) * (1 - fx) + at(left + 1, top) * fx) * (1 - fy)
      + (at(left, top + 1) * (1 - fx) + at(left + 1, top + 1) * fx) * fy
  }
  // Larger pictures: several samples per target pixel, otherwise thin strokes are skipped.
  const samples = step > 1.2 ? 2 : 1
  for (let row = 0; row < NUMBER_HEIGHT; row++) {
    for (let column = 0; column < NUMBER_WIDTH; column++) {
      let sum = 0
      for (let i = 0; i < samples; i++) {
        for (let j = 0; j < samples; j++) {
          const x = box.x + (column + shiftX + (i + 0.5) / samples) * step - 0.5
          const y = box.y + (row + shiftY + (j + 0.5) / samples) * step - 0.5
          sum += bilinear(x, y)
        }
      }
      out[row * NUMBER_WIDTH + column] = sum / samples ** 2
    }
  }
  return out
}

/** Correlation of the picture with a digit and its outline (1 = identical). */
function scoreDigit(area: Float32Array, digit: DigitPixels, left: number): number {
  if (left < 0 || left + digit.width > NUMBER_WIDTH) return 0
  let [sum, square, cross] = [0, 0, 0]
  for (const [x, y, level] of digit.pixels) {
    const value = area[(digit.top + y) * NUMBER_WIDTH + left + x] ?? 0
    sum += value
    square += value ** 2
    cross += value * level
  }
  const variance = square - sum ** 2 / digit.pixels.length
  // A digit is white on black, weaker contrasts belong to the icon.
  if (variance / digit.pixels.length < 40 ** 2) return 0
  return cross / (digit.norm * Math.sqrt(variance))
}

interface NumberReading {
  digits: number[]
  score: number
  clear: boolean
}

function readDigits(area: Float32Array): NumberReading {
  const reading: NumberReading = { digits: [], score: 0, clear: true }
  let range = { ...FIRST_DIGIT }
  while (reading.digits.length < MAX_DIGITS) {
    const ranked = DIGITS.map((digit) => {
      let best = { digit, left: 0, score: 0 }
      for (let left = range.from; left <= range.to; left++) {
        const score = scoreDigit(area, digit, left)
        if (score > best.score) best = { digit, left, score }
      }
      return best
    }).sort((a, b) => b.score - a.score)
    const [first, second] = ranked
    if (!first || first.score < MIN_DIGIT_SCORE) {
      if (first && first.score >= POSSIBLE_DIGIT_SCORE) reading.clear = false
      break
    }
    reading.digits.push(first.digit.digit)
    reading.score += first.score
    if (first.score < CLEAR_DIGIT_SCORE || first.score - (second?.score ?? 0) < CLEAR_DIGIT_LEAD) reading.clear = false
    const end = first.left + first.digit.width
    range = { from: end + DIGIT_GAP.from, to: end + DIGIT_GAP.to }
  }
  return reading
}

/** Reads the stack size in the top left corner of a cell. */
export function readStackSize(image: PixelImage, box: StashBox): { count: number | null, uncertain: boolean } {
  let best: NumberReading | null = null
  for (const shiftY of [-1, -0.5, 0, 0.5, 1]) {
    for (const shiftX of [0, 0.5]) {
      const reading = readDigits(sampleNumber(image, box, shiftX, shiftY))
      if (!reading.digits.length) continue
      const average = reading.score / reading.digits.length
      if (!best || average > best.score / best.digits.length) best = reading
    }
  }
  if (!best || best.digits[0] === 0) return { count: null, uncertain: true }
  return { count: Number(best.digits.join('')), uncertain: !best.clear || box.size < STASH_CELL_SIZE * MIN_CLEAR_SCALE }
}

/** Finds the currency tab in a screenshot and reads its stacks. Works on the picture only, nothing leaves the browser. */
export function scanStash(image: PixelImage, layout: StashLayout = CURRENCY_LAYOUT): StashScanResult {
  const at = locateLayout(findItemCells(image), layout)
  if (!at) return { ok: false }
  const stacks: StashStack[] = []
  for (const slot of layout.slots) {
    const box = { x: at.x + slot.x * at.scale, y: at.y + slot.y * at.scale, size: STASH_CELL_SIZE * at.scale }
    if (isFilled(image, box)) stacks.push({ slot, box, ...readStackSize(image, box) })
  }
  return { ok: true, layout, scale: at.scale, stacks }
}
