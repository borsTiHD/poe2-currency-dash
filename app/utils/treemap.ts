export interface TreemapRect {
  x: number
  y: number
  w: number
  h: number
}

function worstRatio(row: number[], side: number): number {
  let sum = 0
  let max = 0
  let min = Number.POSITIVE_INFINITY
  for (const value of row) {
    sum += value
    if (value > max) max = value
    if (value < min) min = value
  }
  if (sum <= 0 || min <= 0 || side <= 0) return Number.POSITIVE_INFINITY
  const side2 = side * side
  const sum2 = sum * sum
  return Math.max((side2 * max) / sum2, sum2 / (side2 * min))
}

/**
 * Squarified treemap layout (Bruls, Huizing, van Wijk). Values should be sorted
 * descending so the largest rectangles end up in the top-left corner. Returns one
 * rectangle per value in input order; non-positive values get an empty rectangle.
 */
export function squarify(values: number[], rect: TreemapRect): TreemapRect[] {
  const out: TreemapRect[] = values.map(() => ({ x: rect.x, y: rect.y, w: 0, h: 0 }))
  const indices = values
    .map((value, index) => ({ value, index }))
    .filter(item => Number.isFinite(item.value) && item.value > 0)
  const total = indices.reduce((sum, item) => sum + item.value, 0)
  if (!indices.length || total <= 0 || rect.w <= 0 || rect.h <= 0) return out

  const scale = (rect.w * rect.h) / total
  const areas = indices.map(item => item.value * scale)
  const remaining = { ...rect }
  let start = 0

  while (start < areas.length) {
    const side = Math.min(remaining.w, remaining.h)
    const row = [areas[start]!]
    let end = start + 1
    while (end < areas.length && worstRatio([...row, areas[end]!], side) <= worstRatio(row, side)) {
      row.push(areas[end]!)
      end++
    }
    const isLast = end >= areas.length
    const rowSum = row.reduce((sum, value) => sum + value, 0)

    if (remaining.w >= remaining.h) {
      const width = isLast ? remaining.w : Math.min(remaining.w, rowSum / remaining.h)
      let y = remaining.y
      row.forEach((area, offset) => {
        const last = offset === row.length - 1
        const height = last ? remaining.y + remaining.h - y : area / width
        out[indices[start + offset]!.index] = { x: remaining.x, y, w: width, h: height }
        y += height
      })
      remaining.x += width
      remaining.w -= width
    } else {
      const height = isLast ? remaining.h : Math.min(remaining.h, rowSum / remaining.w)
      let x = remaining.x
      row.forEach((area, offset) => {
        const last = offset === row.length - 1
        const width = last ? remaining.x + remaining.w - x : area / height
        out[indices[start + offset]!.index] = { x, y: remaining.y, w: width, h: height }
        x += width
      })
      remaining.y += height
      remaining.h -= height
    }
    start = end
  }
  return out
}
