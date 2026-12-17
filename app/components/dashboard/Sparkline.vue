<script setup lang="ts">
const props = withDefaults(defineProps<{
  values: Array<number | null>
  width?: number
  height?: number
  positive?: boolean
  stretch?: boolean
}>(), {
  width: 96,
  height: 28,
  positive: true,
  stretch: false
})

function downsample(values: number[], threshold: number): number[] {
  if (values.length <= threshold) return values
  if (threshold <= 1) return [values[0] ?? 0]
  if (threshold === 2) return [values[0] ?? 0, values[values.length - 1] ?? 0]

  const out: number[] = [values[0] ?? 0]
  const bucketSize = (values.length - 2) / (threshold - 2)
  let selected = 0

  for (let i = 0; i < threshold - 2; i++) {
    const rangeStart = Math.floor((i + 1) * bucketSize) + 1
    const rangeEnd = Math.min(values.length, Math.floor((i + 2) * bucketSize) + 1)
    const count = Math.max(1, rangeEnd - rangeStart)
    let avgX = 0
    let avgY = 0
    for (let j = rangeStart; j < rangeEnd; j++) {
      avgX += j
      avgY += values[j] ?? 0
    }
    avgX /= count
    avgY /= count

    const start = Math.floor(i * bucketSize) + 1
    const end = Math.min(values.length - 1, Math.floor((i + 1) * bucketSize) + 1)
    const pointA = values[selected] ?? 0
    let maxArea = -1
    let nextSelected = start
    for (let j = start; j < end; j++) {
      const value = values[j] ?? 0
      const area = Math.abs((selected - avgX) * (value - pointA) - (selected - j) * (avgY - pointA))
      if (area > maxArea) {
        maxArea = area
        nextSelected = j
      }
    }
    out.push(values[nextSelected] ?? 0)
    selected = nextSelected
  }

  out.push(values[values.length - 1] ?? 0)
  return out
}

function smoothLine(coords: Array<{ x: number, y: number }>): string {
  const first = coords[0]
  if (!first) return ''
  if (coords.length === 2) {
    const last = coords[1]!
    return `M${first.x.toFixed(2)} ${first.y.toFixed(2)} L${last.x.toFixed(2)} ${last.y.toFixed(2)}`
  }
  let path = `M${first.x.toFixed(2)} ${first.y.toFixed(2)}`
  for (let i = 1; i < coords.length - 1; i++) {
    const current = coords[i]!
    const next = coords[i + 1]!
    const midX = (current.x + next.x) / 2
    const midY = (current.y + next.y) / 2
    path += ` Q${current.x.toFixed(2)} ${current.y.toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`
  }
  const last = coords[coords.length - 1]!
  path += ` L${last.x.toFixed(2)} ${last.y.toFixed(2)}`
  return path
}

const points = computed(() => {
  const raw = props.values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  const budget = Math.max(16, Math.min(80, Math.floor(props.width / 2)))
  const nums = downsample(raw, budget)
  if (nums.length < 2) return null

  const min = Math.min(...nums)
  const max = Math.max(...nums)
  const range = max - min || 1
  const padX = 2
  const padY = 3
  const innerW = props.width - padX * 2
  const innerH = props.height - padY * 2
  const step = innerW / (nums.length - 1)

  const coords = nums.map((v, i) => {
    const x = padX + i * step
    const y = padY + (1 - (v - min) / range) * innerH
    return { x, y }
  })

  const line = smoothLine(coords)
  const last = coords[coords.length - 1]
  const first = coords[0]
  if (!last || !first) return null
  const area = `${line} L${last.x.toFixed(2)} ${(props.height - padY).toFixed(2)} L${first.x.toFixed(2)} ${(props.height - padY).toFixed(2)} Z`

  return { line, area, last }
})

const stroke = computed(() => props.positive ? 'var(--ui-color-success-500)' : 'var(--ui-color-error-500)')
const fill = computed(() => props.positive ? 'var(--ui-color-success-500)' : 'var(--ui-color-error-500)')
</script>

<template>
  <svg
    v-if="points"
    :width="width"
    :height="height"
    :viewBox="`0 0 ${width} ${height}`"
    :preserveAspectRatio="stretch ? 'none' : undefined"
    class="block"
    :class="stretch ? 'h-full w-full' : ''"
    aria-hidden="true"
  >
    <path
      :d="points.area"
      :fill="fill"
      :fill-opacity="stretch ? 0.16 : 0.12"
    />
    <path
      :d="points.line"
      :stroke="stroke"
      stroke-width="1.6"
      :vector-effect="stretch ? 'non-scaling-stroke' : undefined"
      stroke-linecap="round"
      stroke-linejoin="round"
      fill="none"
    />
    <circle
      v-if="!stretch"
      :cx="points.last.x"
      :cy="points.last.y"
      r="2"
      :fill="stroke"
    />
  </svg>
  <span
    v-else
    class="inline-block text-[11px] text-dimmed"
  >—</span>
</template>
