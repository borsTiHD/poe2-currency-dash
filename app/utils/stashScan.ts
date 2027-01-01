import { STASH_DIGITS, type DigitShape } from '~/utils/stashDigits'
import { STASH_CELL_SIZE, STASH_LAYOUTS, type StashLayout, type StashSlot } from '~/utils/stashLayouts'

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
  /** Only for cells that are not square; `size` is their height then. */
  width?: number
}

export interface StashStack {
  slot: StashSlot
  box: StashBox
  /** null when the slot holds an item but its number cannot be read. */
  count: number | null
  /** The number was read, but at least one digit is not clear. */
  uncertain: boolean
  /** Look of the icon, only for free slots. */
  print?: string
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
/** Largest distance between a cell and its slot, as a share of the cell size. */
const POSITION_TOLERANCE = 0.06
/** The colored background of greater tiers starts a little further inside. */
const SIZE_TOLERANCE = 0.06
/** From here on the positions of the cells settle the size, below that the frames of the slots do. */
const MIN_MATCHED_CELLS = 5
/** Share of the cells inside the tab area that have to lie on a slot of the layout. */
const MIN_EXPLAINED = 0.85
const MAX_ANCHORS = 3
const FRAME_SAMPLES = [0.15, 0.3, 0.45, 0.6, 0.75, 0.88]
const MIN_FRAME_CONTRAST = 8
const MIN_LAYOUT_SCORE = 0.7
/** Stricter without items: only the frames tell which tab it is. */
const MIN_EMPTY_LAYOUT_SCORE = 0.85
/** Below 1 because larger cells and cells with a pale frame are not found. */
const MIN_FRAMED_SLOTS = 0.6
const POLISH_ROUNDS = 4
const POLISH_STEPS = 8
const MIN_EMPTY_FRAME_SCORE = 0.8
const MIN_EMPTY_FRAMES = 8
const MIN_EMPTY_SCALE = 0.5
/** A cell can measure a pixel too much, which is a lot in small pictures. */
const SCALE_RANGE = 0.04
const TUNE_SLOTS = 16
const NEIGHBORS = 4
const NEIGHBOR_SCALES = [0.97, 0.985, 1, 1.015, 1.03]
const MIN_NEIGHBOR_SCORE = 0.5
const SCALE_STEP = 0.0025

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
  // Greater tiers have a glow around the icon that forms a second, smaller square.
  return cells.filter(cell => !cells.some(other => other.size > cell.size && other.x <= cell.x && other.y <= cell.y
    && other.x + other.size >= cell.x + cell.size && other.y + other.size >= cell.y + cell.size))
}

type Pair = [StashSlot, Cell]

function slotSize(slot: StashSlot): number {
  return slot.size ?? STASH_CELL_SIZE
}

/** Pairs every slot that has a cell on it with that cell. */
function matchCells(cells: Cell[], layout: StashLayout, at: Placement): Pair[] {
  const pairs: Pair[] = []
  for (const slot of layout.slots) {
    const size = slotSize(slot) * at.scale
    const [x, y] = [at.x + slot.x * at.scale + size / 2, at.y + slot.y * at.scale + size / 2]
    const tolerance = POSITION_TOLERANCE * size
    const cell = cells.find(item => Math.abs(item.size - size) <= size * SIZE_TOLERANCE
      && Math.abs(item.x + item.size / 2 - x) <= tolerance && Math.abs(item.y + item.size / 2 - y) <= tolerance)
    if (cell) pairs.push([slot, cell])
  }
  return pairs
}

/** Least squares fit of scale and position to the centers of the matched cells. */
function refinePlacement(pairs: Pair[], fallback: Placement): Placement {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  const points = pairs.map(([slot, cell]) => ({
    slotX: slot.x + slotSize(slot) / 2,
    slotY: slot.y + slotSize(slot) / 2,
    cellX: cell.x + cell.size / 2,
    cellY: cell.y + cell.size / 2
  }))
  const slotX = mean(points.map(point => point.slotX))
  const slotY = mean(points.map(point => point.slotY))
  const cellX = mean(points.map(point => point.cellX))
  const cellY = mean(points.map(point => point.cellY))
  let [cross, square] = [0, 0]
  for (const point of points) {
    cross += (point.slotX - slotX) * (point.cellX - cellX) + (point.slotY - slotY) * (point.cellY - cellY)
    square += (point.slotX - slotX) ** 2 + (point.slotY - slotY) ** 2
  }
  const scale = square ? cross / square : fallback.scale
  return { scale, x: cellX - slotX * scale, y: cellY - slotY * scale }
}

/** Brightness without blue, so the frame stands out from the background of an item, too. */
function toBrightness({ width, height, data }: PixelImage): Uint8Array {
  const out = new Uint8Array(width * height)
  for (let i = 0; i < out.length; i++) out[i] = (data[i * 4]! + data[i * 4 + 1]!) / 2
  return out
}

/** Outward direction of the four sides of a slot; the sides at the top and the left come from its corner. */
const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]] as const

/**
 * Share of the four sides of a slot (0-1) where a brighter frame surrounds the dark inside; the weakest side counts.
 * Runs for every slot at every place that is tried, so it stops as soon as a side cannot lower the result any more.
 */
function frameScore(image: PixelImage, brightness: Uint8Array, box: StashBox, step: number): number {
  const at = (x: number, y: number) => {
    const column = Math.round(x)
    const row = Math.round(y)
    return column < 0 || row < 0 || column >= image.width || row >= image.height ? 0 : brightness[row * image.width + column]!
  }
  const width = box.width ?? box.size
  let weakest = FRAME_SAMPLES.length
  for (const [dx, dy] of SIDES) {
    let framed = 0
    for (let index = 0; index < FRAME_SAMPLES.length && framed < weakest; index++) {
      const share = FRAME_SAMPLES[index]!
      const x = dx > 0 ? box.x + width - 1 : dx < 0 ? box.x : box.x + share * width
      const y = dy > 0 ? box.y + box.size - 1 : dy < 0 ? box.y : box.y + share * box.size
      const frame = (at(x + dx * 2.5 * step, y + dy * 2.5 * step) + at(x + dx * 4 * step, y + dy * 4 * step)) / 2
      const inside = (at(x - dx * 1.5 * step, y - dy * 1.5 * step) + at(x - dx * 3 * step, y - dy * 3 * step)) / 2
      if (frame > inside + MIN_FRAME_CONTRAST) framed++
    }
    weakest = framed
    if (!weakest) return 0
  }
  return weakest / FRAME_SAMPLES.length
}

function slotBox(slot: StashSlot, at: Placement): StashBox {
  return {
    x: at.x + slot.x * at.scale,
    y: at.y + slot.y * at.scale,
    size: slotSize(slot) * at.scale,
    ...(slot.width ? { width: slot.width * at.scale } : {})
  }
}

/** Average frame score over the slots of a layout. */
function layoutScore(image: PixelImage, brightness: Uint8Array, layout: StashLayout, at: Placement): number {
  return layout.slots.reduce((sum, slot) => sum + frameScore(image, brightness, slotBox(slot, at), at.scale), 0) / layout.slots.length
}

const neighborsOfLayout = new WeakMap<StashLayout, Map<StashSlot, StashSlot[]>>()

/** The slots next to every slot, as a quick check before all slots are compared. Found out once per layout. */
function neighborSlots(layout: StashLayout): Map<StashSlot, StashSlot[]> {
  const known = neighborsOfLayout.get(layout)
  if (known) return known
  const distance = (a: StashSlot, b: StashSlot) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
  const neighbors = new Map(layout.slots.map(slot => [
    slot,
    layout.slots.filter(other => other !== slot).sort((a, b) => distance(a, slot) - distance(b, slot)).slice(0, NEIGHBORS)
  ]))
  neighborsOfLayout.set(layout, neighbors)
  return neighbors
}

/** Placement with `slot` centered on the cell. */
function placeOnCell(slot: StashSlot, cell: Cell, scale: number): Placement {
  return {
    scale,
    x: cell.x + cell.size / 2 - (slot.x + slotSize(slot) / 2) * scale,
    y: cell.y + cell.size / 2 - (slot.y + slotSize(slot) / 2) * scale
  }
}

/** Up to `TUNE_SLOTS` slots spread over the layout. */
function sampleSlots({ slots }: StashLayout): StashSlot[] {
  const step = Math.max(1, slots.length / TUNE_SLOTS)
  return Array.from({ length: Math.min(slots.length, TUNE_SLOTS) }, (_, index) => slots[Math.floor(index * step)]!)
}

/** Tries small changes of the size around the given cell; needed when few cells leave the size unclear. */
function tuneScale(image: PixelImage, brightness: Uint8Array, layout: StashLayout, slot: StashSlot, cell: Cell): Placement & { score: number } {
  const estimate = cell.size / slotSize(slot)
  const sample = { ...layout, slots: sampleSlots(layout) }
  let best = { x: 0, y: 0, scale: estimate, score: -1 }
  for (let change = -SCALE_RANGE; change <= SCALE_RANGE; change += SCALE_STEP) {
    const at = placeOnCell(slot, cell, estimate * (1 + change))
    const score = layoutScore(image, brightness, sample, at)
    if (score > best.score) best = { ...at, score }
  }
  return { ...best, score: layoutScore(image, brightness, layout, best) }
}

/** Whether the cells inside the tab area lie on its slots. */
function explainsCells(cells: Cell[], layout: StashLayout, at: Placement): boolean {
  const boxes = layout.slots.map(slot => slotBox(slot, at))
  const smallest = Math.min(...boxes.map(box => box.size))
  const right = Math.max(...boxes.map(box => box.x + box.size / 2))
  const bottom = Math.max(...boxes.map(box => box.y + box.size / 2))
  const inside = cells.filter(cell => cell.size > smallest * 0.8
    && cell.x > at.x - smallest / 2 && cell.x < right && cell.y > at.y - smallest / 2 && cell.y < bottom)
  return matchCells(cells, layout, at).length >= inside.length * MIN_EXPLAINED
}

export interface LocatedLayout {
  layout: StashLayout
  at: Placement
  /** Average frame score of its slots. */
  score: number
}

/**
 * Finds out which tab the picture shows and where. Every item cell has to lie on some slot, so the first cells from
 * the left are tried on all slots; the frames of all slots, also of empty ones, decide.
 */
export function locateLayout(
  image: PixelImage,
  cells: Cell[],
  layouts: StashLayout[]
): LocatedLayout | null {
  const brightness = toBrightness(image)
  const anchors = [...cells].sort((a, b) => a.x - b.x).slice(0, MAX_ANCHORS)
  let best: LocatedLayout | null = null
  for (const layout of layouts) {
    const neighbors = neighborSlots(layout)
    const hasNeighbors = (slot: StashSlot, cell: Cell) => NEIGHBOR_SCALES.some((change) => {
      const at = placeOnCell(slot, cell, cell.size / slotSize(slot) * change)
      const near = neighbors.get(slot)!
      return near.reduce((sum, other) => sum + frameScore(image, brightness, slotBox(other, at), at.scale), 0) >= near.length * MIN_NEIGHBOR_SCORE
    })
    for (const anchor of anchors) {
      for (const slot of layout.slots) {
        const start = placeOnCell(slot, anchor, anchor.size / slotSize(slot))
        const pairs = matchCells(cells, layout, start)
        let found: Placement & { score: number }
        if (pairs.length >= MIN_MATCHED_CELLS) {
          const at = refinePlacement(pairs, start)
          if (!explainsCells(cells, layout, at)) continue
          found = { ...at, score: layoutScore(image, brightness, layout, at) }
        } else {
          if (!hasNeighbors(slot, anchor)) continue
          found = tuneScale(image, brightness, layout, slot, anchor)
        }
        const { score, ...at } = found
        if (score < MIN_LAYOUT_SCORE || !explainsCells(cells, layout, at)) continue
        // Weighted by the number of slots: the grid of a small tab can be part of a larger one.
        if (!best || score * layout.slots.length > best.score * best.layout.slots.length) best = { layout, at, score }
      }
    }
  }
  if (!best) return null
  const pairs = matchCells(cells, best.layout, best.at)
  const at = pairs.length > 1 ? refinePlacement(pairs, best.at) : best.at
  const score = layoutScore(image, brightness, best.layout, at)
  // Two cells next to each other measure the size worse than the frames do.
  return pairs.length >= MIN_MATCHED_CELLS || score >= best.score ? { layout: best.layout, at, score } : best
}

/** Frames of empty slots with the given inner size, as a replacement for item cells. */
function findEmptyFrames(image: PixelImage, brightness: Uint8Array, size: number, scale: number): Cell[] {
  const { width, height } = image
  const found: Array<Cell & { score: number }> = []
  const middle = Math.round(size / 2)
  const [outside, inside] = [Math.round(3 * scale), Math.round(2 * scale)]
  const isEdge = (index: number, direction: number) =>
    brightness[index - direction * outside]! > brightness[index + direction * inside]! + MIN_FRAME_CONTRAST
  const step = scale < 1 ? 1 : 2
  for (let y = outside + 1; y < height - size - outside; y += step) {
    for (let x = outside + 1; x < width - size - outside; x += step) {
      if (!isEdge(y * width + x + middle, width) || !isEdge((y + middle) * width + x, 1)) continue
      const score = frameScore(image, brightness, { x, y, size }, scale)
      if (score >= MIN_EMPTY_FRAME_SCORE) found.push({ x, y, size, score })
    }
  }
  const frames: Cell[] = []
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  for (const { x, y, score } of found.sort((a, b) => b.score - a.score)) {
    if (frames.some(frame => Math.max(Math.abs(frame.x - x), Math.abs(frame.y - y)) <= size / 2)) continue
    // Several neighboring positions fit equally well, the frame lies in their middle.
    const equal = found.filter(other => other.score === score && Math.abs(other.x - x) < size / 6 && Math.abs(other.y - y) < size / 6)
    frames.push({ x: mean(equal.map(other => other.x)), y: mean(equal.map(other => other.y)), size })
  }
  return frames
}

/** Placement in which the most slots of the layout have a frame; null when too many of them have none. */
function fitFrames(frames: Cell[], layout: StashLayout): Placement | null {
  let best: { pairs: Pair[], start: Placement } | null = null
  for (const frame of [...frames].sort((a, b) => a.x - b.x).slice(0, MAX_ANCHORS)) {
    for (const slot of layout.slots) {
      const start = placeOnCell(slot, frame, frame.size / slotSize(slot))
      const pairs = matchCells(frames, layout, start)
      if (!best || pairs.length > best.pairs.length) best = { pairs, start }
    }
  }
  return best && best.pairs.length >= layout.slots.length * MIN_FRAMED_SLOTS ? refinePlacement(best.pairs, best.start) : null
}

/** Moves and resizes the placement in small steps as long as the frames fit better. */
function polishPlacement(image: PixelImage, brightness: Uint8Array, layout: StashLayout, start: Placement): Placement & { score: number } {
  const step = Math.max(0.5, start.scale / 2)
  const width = Math.max(...layout.slots.map(slot => slot.x))
  let best = { ...start, score: layoutScore(image, brightness, layout, start) }
  for (let round = 0; round < POLISH_ROUNDS; round++) {
    const before = best.score
    for (const [dx, dy, dScale] of [[1, 0, 0], [0, 1, 0], [-0.5, -0.5, 1]] as const) {
      const center = best
      for (let count = -POLISH_STEPS; count <= POLISH_STEPS; count++) {
        const growth = dScale * count * step / width
        const at = {
          scale: center.scale + growth,
          x: center.x + (dScale ? dx * growth * width : dx * count * step),
          y: center.y + (dScale ? dy * growth * width : dy * count * step)
        }
        const score = layoutScore(image, brightness, layout, at)
        if (score > best.score) best = { ...at, score }
      }
    }
    if (best.score === before) break
  }
  return best
}

/** Finds a tab without any item. The size of the game has to be known roughly, as there is nothing to measure it by. */
function locateEmptyLayout(image: PixelImage, layouts: StashLayout[], scales: number[]): LocatedLayout | null {
  const brightness = toBrightness(image)
  let best: LocatedLayout | null = null
  for (const scale of scales) {
    for (const side of new Set(layouts.map(layout => slotSize(layout.slots[0]!)))) {
      const frames = findEmptyFrames(image, brightness, side * scale, scale)
      if (frames.length < MIN_EMPTY_FRAMES) continue
      for (const layout of layouts) {
        const rough = fitFrames(frames, layout)
        if (!rough) continue
        const { score, ...at } = polishPlacement(image, brightness, layout, rough)
        if (score >= MIN_EMPTY_LAYOUT_SCORE && (!best || score * layout.slots.length > best.score * best.layout.slots.length)) best = { layout, at, score }
      }
    }
    if (best) break
  }
  return best
}

/** Share of the edge that is blue. Measured: up to 0.05 in empty slots, from 0.23 with an item (red glow of perfect essences). */
const MIN_BLUE_SHARE = 0.12
const MIN_BLUE_LEAD = 12
const BORDER = 5

/** Whether a slot holds an item, judged by the color of the edge around the icon. */
function isFilled(image: PixelImage, box: StashBox, step: number): boolean {
  const height = Math.round(box.size / step)
  const width = Math.round((box.width ?? box.size) / step)
  let [blue, count] = [0, 0]
  for (let row = 1; row < height - 1; row++) {
    for (let column = 1; column < width - 1; column++) {
      const inner = Math.min(row, column, height - 1 - row, width - 1 - column)
      if (inner >= BORDER) continue
      const x = Math.round(box.x + column * step)
      const y = Math.round(box.y + row * step)
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue
      const index = (y * image.width + x) * 4
      if (image.data[index + 2]! > Math.max(image.data[index]!, image.data[index + 1]!) + MIN_BLUE_LEAD) blue++
      count++
    }
  }
  return count > 0 && blue / count >= MIN_BLUE_SHARE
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
function sampleNumber(image: PixelImage, box: StashBox, step: number, shiftX: number, shiftY: number): Float32Array {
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

/** Reads the stack size in the top left corner of a cell. `scale` is that of the game, the digits are as large in small cells. */
export function readStackSize(image: PixelImage, box: StashBox, scale: number): { count: number | null, uncertain: boolean } {
  let best: NumberReading | null = null
  for (const shiftY of [-1, -0.5, 0, 0.5, 1]) {
    for (const shiftX of [0, 0.5]) {
      const reading = readDigits(sampleNumber(image, box, scale, shiftX, shiftY))
      if (!reading.digits.length) continue
      const average = reading.score / reading.digits.length
      if (!best || average > best.score / best.digits.length) best = reading
    }
  }
  if (!best || best.digits[0] === 0) return { count: null, uncertain: true }
  return { count: Number(best.digits.join('')), uncertain: !best.clear || scale < MIN_CLEAR_SCALE }
}

const PRINT_GRID = 14
const PRINT_SAMPLES = 4
/** The part with the number is left out. */
const PRINT_NUMBER = { columns: 10, rows: 5 }
/** Largest average color difference between two pictures of the same icon at the same resolution. */
const MAX_PRINT_DISTANCE = 1.5

/** Average colors of a grid over the icon without its number, as a short text. */
export function iconPrint(image: PixelImage, box: StashBox): string {
  let out = ''
  const step = box.size / PRINT_GRID
  for (let row = 0; row < PRINT_GRID; row++) {
    for (let column = 0; column < PRINT_GRID; column++) {
      if (row < PRINT_NUMBER.rows && column < PRINT_NUMBER.columns) continue
      const sums = [0, 0, 0]
      for (let sample = 0; sample < PRINT_SAMPLES ** 2; sample++) {
        const [i, j] = [sample % PRINT_SAMPLES, Math.floor(sample / PRINT_SAMPLES)]
        const x = Math.min(image.width - 1, Math.max(0, Math.round(box.x + (column + (i + 0.5) / PRINT_SAMPLES) * step - 0.5)))
        const y = Math.min(image.height - 1, Math.max(0, Math.round(box.y + (row + (j + 0.5) / PRINT_SAMPLES) * step - 0.5)))
        for (let channel = 0; channel < 3; channel++) sums[channel]! += image.data[(y * image.width + x) * 4 + channel]!
      }
      out += String.fromCharCode(...sums.map(sum => Math.round(sum / PRINT_SAMPLES ** 2)))
    }
  }
  return btoa(out)
}

/**
 * Whether two prints show the same icon. Strict on purpose: the tiers of an item differ only in their small numeral,
 * so a picture at another resolution is rather asked for again than taken for the wrong tier.
 */
export function samePrint(a: string, b: string): boolean {
  if (a.length !== b.length || !a) return false
  const [first, second] = [atob(a), atob(b)]
  let sum = 0
  for (let i = 0; i < first.length; i++) sum += Math.abs(first.charCodeAt(i) - second.charCodeAt(i))
  return sum / first.length <= MAX_PRINT_DISTANCE
}

/** Height of the game the layouts were measured at. */
export const STASH_REFERENCE_HEIGHT = 1440

/**
 * Recognizes the stash tab in a screenshot and reads its stacks. Works on the picture only, nothing leaves the
 * browser. `gameHeights` are the likely heights of the game in pixels; only a tab without any item needs them.
 */
export function scanStash(image: PixelImage, { layouts = STASH_LAYOUTS, gameHeights = [STASH_REFERENCE_HEIGHT] } = {}): StashScanResult {
  const scales = [...new Set([image.height, ...gameHeights])].map(height => height / STASH_REFERENCE_HEIGHT).filter(scale => scale >= MIN_EMPTY_SCALE)
  const found = locateLayout(image, findItemCells(image), layouts) ?? locateEmptyLayout(image, layouts, scales)
  if (!found) return { ok: false }
  const { layout, at } = found
  const stacks: StashStack[] = []
  for (const slot of layout.slots) {
    const box = slotBox(slot, at)
    if (!isFilled(image, box, at.scale)) continue
    stacks.push({ slot, box, ...readStackSize(image, box, at.scale), ...(slot.name ? {} : { print: iconPrint(image, box) }) })
  }
  return { ok: true, layout, scale: at.scale, stacks }
}
