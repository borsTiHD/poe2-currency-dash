<script setup lang="ts">
import {
  MAX_TOOLTIP_ROWS,
  MAX_TOOLTIP_ROWS_NARROW,
  placeTooltip,
  tooltipRowWindow,
  type ChartTooltipContent
} from '~/utils/chartTooltip'

const props = defineProps<{
  /** Hovered point in pixels of the chart; the parent element has to be positioned and as large as the chart. */
  anchor?: { x: number, y: number }
  content: ChartTooltipContent | null
}>()

/** The chart is gone, so nothing would end the hover state. */
const emit = defineEmits<{ gone: [] }>()

const VISIBLE_MARGIN = 8
/** Sticky header incl. the market tabs. */
const HEADER_HEIGHT = 96
const NARROW_SCREEN = 640

const { t } = useI18n()
const box = ref<HTMLElement | null>(null)
const position = ref({ left: 0, top: 0 })

const shownRows = computed(() => {
  const rows = props.content?.rows ?? []
  const focus = rows.findIndex(row => row.key === (props.content?.highlightKey ?? props.content?.focusKey))
  const max = window.innerWidth < NARROW_SCREEN ? MAX_TOOLTIP_ROWS_NARROW : MAX_TOOLTIP_ROWS
  const { start, end } = tooltipRowWindow(rows.length, focus, max)
  return { rows: rows.slice(start, end), above: start, below: rows.length - end }
})

function rowClass(key: string): string {
  const { highlightKey, focusKey } = props.content ?? {}
  if (highlightKey) return key === highlightKey ? 'font-semibold text-highlighted' : 'text-dimmed'
  return key === focusKey && shownRows.value.rows.length > 1 ? 'font-semibold text-highlighted' : ''
}

watch([() => props.anchor, () => props.content], () => {
  const element = box.value
  const parent = element?.offsetParent
  if (!element || !parent || !props.anchor) return
  const area = parent.getBoundingClientRect()
  position.value = placeTooltip({
    anchor: props.anchor,
    box: { width: element.offsetWidth, height: element.offsetHeight },
    area: { width: area.width, height: area.height },
    visible: { top: HEADER_HEIGHT - area.top, bottom: window.innerHeight - VISIBLE_MARGIN - area.top }
  })
}, { flush: 'post' })

onBeforeUnmount(() => emit('gone'))
</script>

<template>
  <div
    v-if="content"
    ref="box"
    aria-hidden="true"
    class="pointer-events-none absolute z-20 w-max max-w-[min(24rem,100%)] border border-accented bg-default px-3 py-2 text-xs leading-5 text-default shadow-lg"
    :style="{ left: `${position.left}px`, top: `${position.top}px` }"
  >
    <p class="font-semibold text-highlighted">
      {{ content.title }}
    </p>
    <p
      v-if="content.subtitle"
      class="truncate text-[11px] leading-4 text-muted"
    >
      {{ content.subtitle }}
    </p>

    <div
      class="mt-1 grid gap-x-3"
      :class="content.columns ? 'grid-cols-[minmax(0,1fr)_auto_auto]' : 'grid-cols-[minmax(0,1fr)_auto]'"
    >
      <template v-if="content.columns">
        <span />
        <span class="text-right text-[11px] leading-4 text-muted">{{ content.columns.value }}</span>
        <span class="text-right text-[11px] leading-4 text-muted">{{ content.columns.detail }}</span>
      </template>
      <p
        v-if="shownRows.above"
        class="col-span-full text-[11px] leading-4 text-muted"
      >
        {{ t('chart.tooltipMoreAbove', { count: shownRows.above }) }}
      </p>
      <div
        v-for="row in shownRows.rows"
        :key="row.key"
        class="contents"
      >
        <span
          class="flex min-w-0 items-center gap-1.5"
          :class="rowClass(row.key)"
        >
          <span
            v-if="row.color"
            class="size-2 shrink-0 rounded-full"
            :style="{ backgroundColor: row.color }"
          />
          <ItemIcon
            v-if="row.image"
            :src="row.image"
            :fallback="false"
            class="size-4 shrink-0 object-contain"
          />
          <span class="truncate">{{ row.label }}</span>
        </span>
        <span
          class="text-right whitespace-nowrap"
          :class="rowClass(row.key) || 'text-highlighted'"
        >{{ row.value }}</span>
        <span
          v-if="content.columns"
          class="text-right whitespace-nowrap text-muted"
        >{{ row.detail }}</span>
      </div>
      <p
        v-if="shownRows.below"
        class="col-span-full text-[11px] leading-4 text-muted"
      >
        {{ t('chart.tooltipMoreBelow', { count: shownRows.below }) }}
      </p>
    </div>

    <dl
      v-if="content.cells"
      class="mt-0.5 flex flex-wrap gap-x-4"
    >
      <div
        v-for="cell in content.cells"
        :key="cell.label"
      >
        <dt class="text-[11px] leading-4 text-muted">
          {{ cell.label }}
        </dt>
        <dd :class="cell.strong ? 'font-semibold text-highlighted' : ''">
          {{ cell.value }}
        </dd>
      </div>
    </dl>

    <div
      v-if="content.extraRows?.length"
      class="mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-t border-default pt-1"
    >
      <template
        v-for="row in content.extraRows"
        :key="row.key"
      >
        <span class="flex min-w-0 items-center gap-1.5 text-muted">
          <span
            class="h-0.5 w-2 shrink-0"
            :style="{ backgroundColor: row.color }"
          />
          <span class="truncate">{{ row.label }}</span>
        </span>
        <span class="text-right whitespace-nowrap">{{ row.value }}</span>
      </template>
    </div>

    <div
      v-if="content.notes?.length"
      class="mt-1 border-t border-default pt-1 text-[11px] leading-4 text-muted"
    >
      <p
        v-for="note in content.notes"
        :key="note"
      >
        {{ note }}
      </p>
    </div>
  </div>
</template>
