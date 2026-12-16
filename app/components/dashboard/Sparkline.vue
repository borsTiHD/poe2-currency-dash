<script setup lang="ts">
const props = withDefaults(defineProps<{
  values: Array<number | null>
  width?: number
  height?: number
  positive?: boolean
}>(), {
  width: 96,
  height: 28,
  positive: true
})

function downsample(values: number[], max: number): number[] {
  if (values.length <= max) return values
  const out: number[] = []
  const step = (values.length - 1) / (max - 1)
  for (let i = 0; i < max; i++) {
    const v = values[Math.round(i * step)]
    if (v !== undefined) out.push(v)
  }
  return out
}

const points = computed(() => {
  const raw = props.values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  const nums = downsample(raw, 200)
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

  const line = coords.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ')
  const last = coords[coords.length - 1]
  const first = coords[0]
  if (!last || !first) return null
  const area = `${line} L ${last.x.toFixed(2)} ${(props.height - padY).toFixed(2)} L ${first.x.toFixed(2)} ${(props.height - padY).toFixed(2)} Z`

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
    class="block"
    aria-hidden="true"
  >
    <path
      :d="points.area"
      :fill="fill"
      fill-opacity="0.12"
    />
    <path
      :d="points.line"
      :stroke="stroke"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      fill="none"
    />
    <circle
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
