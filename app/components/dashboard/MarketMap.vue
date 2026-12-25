<script setup lang="ts">
import type { ExchangeType } from '~~/shared/types/poe'
import type { ChangeRangeMode } from '~~/shared/types/constants'
import { currencyDetailLink } from '~/utils/routes'
import { formatChange, formatRateDisplay, formatSwing } from '~/utils/rates'
import {
  MARKET_MAP_COLORS,
  MARKET_MAP_GROUP_HEADER,
  MARKET_MAP_STEPS,
  changeColor,
  layoutMarketMap,
  type MarketMapItem,
  type MarketMapSizeMetric,
  type MarketMapSizeMode,
  type MarketMapTile
} from '~/utils/marketMap'

const props = defineProps<{
  items: MarketMapItem[]
  metric: MarketMapSizeMetric
  sizeMode: MarketMapSizeMode
  changeCap: number
  invert: boolean
  targetName: string
  primaryName: string
  league: string
  type: ExchangeType
  target: string
  range: ChangeRangeMode
}>()

const { t, locale } = useI18n()
const { origin } = useConversionTexts()

const container = ref<HTMLElement | null>(null)
const width = ref(0)
let observer: ResizeObserver | null = null

onMounted(() => {
  if (!container.value) return
  width.value = container.value.clientWidth
  observer = new ResizeObserver((entries) => {
    const entry = entries[0]
    if (entry) width.value = Math.floor(entry.contentRect.width)
  })
  observer.observe(container.value)
})
onBeforeUnmount(() => observer?.disconnect())

const height = computed(() => {
  if (!width.value) return 520
  if (width.value < 640) return Math.round(Math.max(480, width.value * 1.25))
  return Math.round(Math.min(760, Math.max(420, width.value * 0.58)))
})

const layout = computed(() => layoutMarketMap(props.items, {
  width: width.value,
  height: height.value,
  sizeMode: props.sizeMode,
  metric: props.metric
}))
const nested = computed(() => layout.value.groups.length > 1)

const compact = computed(() => new Intl.NumberFormat(locale.value, { notation: 'compact', maximumFractionDigits: 1 }))
const percent = computed(() => new Intl.NumberFormat(locale.value, { style: 'percent', maximumFractionDigits: 1 }))

const OTHERS_PATTERN = 'repeating-linear-gradient(135deg, rgba(255,255,255,0.07) 0 2px, transparent 2px 7px)'

function tileStyle(tile: MarketMapTile) {
  const { x, y, w, h } = tile.rect
  const gap = w > 4 && h > 4 ? 1 : 0
  return {
    left: `${x + gap}px`,
    top: `${y + gap}px`,
    width: `${Math.max(0, w - gap * 2)}px`,
    height: `${Math.max(0, h - gap * 2)}px`,
    backgroundColor: tile.kind === 'others' ? MARKET_MAP_COLORS.others : changeColor(tile.item?.change, props.changeCap),
    ...(tile.kind === 'others' ? { backgroundImage: OTHERS_PATTERN } : {})
  }
}

function groupStyle(rect: { x: number, y: number, w: number, h: number }) {
  return { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` }
}

type TileDetail = 'full' | 'name' | 'change' | 'none'
function tileDetail(tile: MarketMapTile): TileDetail {
  const { w, h } = tile.rect
  if (w >= 96 && h >= 64) return 'full'
  if (w >= 64 && h >= 38) return 'name'
  if (w >= 38 && h >= 20) return 'change'
  return 'none'
}

function nameSize(tile: MarketMapTile): string {
  const area = tile.rect.w * tile.rect.h
  if (area > 60000) return 'text-base'
  if (area > 20000) return 'text-sm'
  return 'text-xs'
}

function linkFor(item: MarketMapItem) {
  return currencyDetailLink(item.id, {
    league: props.league,
    type: props.type,
    target: props.target,
    range: props.range
  })
}

function sizeLabel(item: MarketMapItem): string | null {
  if (!(item.size > 0)) return null
  if (props.metric === 'volume' || props.metric === 'ggg') return t('marketMap.sizeVolumeValue', { value: compact.value.format(item.size), currency: props.primaryName })
  if (props.metric === 'listings') return t('marketMap.sizeListingsValue', { value: compact.value.format(item.size) })
  return null
}

function rateLabel(item: MarketMapItem): string {
  if (item.rate === null) return '—'
  return props.invert
    ? t('marketMap.rateInverted', { value: formatRateDisplay(item.rate), name: item.name, target: props.targetName })
    : t('marketMap.rate', { value: formatRateDisplay(item.rate), target: props.targetName })
}

const hovered = ref<MarketMapTile | null>(null)
const pointer = ref({ x: 0, y: 0 })
const CARD_WIDTH = 260

function onPointerMove(event: PointerEvent, tile: MarketMapTile) {
  const box = container.value?.getBoundingClientRect()
  if (!box) return
  hovered.value = tile
  pointer.value = { x: event.clientX - box.left, y: event.clientY - box.top }
}

function onFocus(tile: MarketMapTile) {
  hovered.value = tile
  pointer.value = { x: tile.rect.x + tile.rect.w / 2, y: tile.rect.y + tile.rect.h / 2 }
}

function clearHover(tile?: MarketMapTile) {
  if (!tile || hovered.value?.key === tile.key) hovered.value = null
}

const cardStyle = computed(() => {
  const offset = 14
  const flipX = pointer.value.x + offset + CARD_WIDTH > width.value
  const x = flipX ? Math.max(0, pointer.value.x - offset - CARD_WIDTH) : pointer.value.x + offset
  const flipY = pointer.value.y > height.value * 0.6
  return {
    left: `${x}px`,
    width: `${CARD_WIDTH}px`,
    ...(flipY ? { bottom: `${height.value - pointer.value.y + offset}px` } : { top: `${pointer.value.y + offset}px` })
  }
})

const othersPreview = computed(() => (hovered.value?.others ?? []).slice(0, 8))

function changeClass(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || Math.abs(value) < 0.05) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}

const legendSteps = computed(() => {
  const steps: Array<{ color: string, key: string }> = []
  for (let i = MARKET_MAP_STEPS; i >= 1; i--) steps.push({ color: MARKET_MAP_COLORS.negative[i - 1]!, key: `n${i}` })
  steps.push({ color: MARKET_MAP_COLORS.neutral, key: 'zero' })
  for (let i = 1; i <= MARKET_MAP_STEPS; i++) steps.push({ color: MARKET_MAP_COLORS.positive[i - 1]!, key: `p${i}` })
  return steps
})
</script>

<template>
  <div class="space-y-3">
    <div
      ref="container"
      class="relative w-full overflow-hidden bg-(--ui-bg-accented)"
      :style="{ height: `${height}px` }"
      @pointerleave="clearHover()"
    >
      <template v-if="width">
        <div
          v-for="group in layout.groups"
          :key="`group:${group.key}`"
          class="pointer-events-none absolute"
          :class="nested ? 'border border-(--ui-bg)' : ''"
          :style="groupStyle(group.rect)"
        >
          <div
            v-if="group.showLabel"
            class="flex items-center gap-1.5 truncate bg-(--ui-bg-elevated) px-1.5 font-condensed text-[11px] font-semibold tracking-[0.1em] text-toned uppercase"
            :style="{ height: `${MARKET_MAP_GROUP_HEADER}px` }"
          >
            <span class="truncate">{{ group.key || t('marketMap.groupOther') }}</span>
            <span class="font-normal text-dimmed">{{ percent.format(group.share) }}</span>
          </div>
        </div>

        <template
          v-for="tile in layout.tiles"
          :key="tile.key"
        >
          <NuxtLink
            v-if="tile.kind === 'item' && tile.item"
            :to="linkFor(tile.item)"
            class="absolute flex flex-col items-center justify-center overflow-hidden px-1 text-center text-white transition-[filter] hover:brightness-125 focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
            :style="tileStyle(tile)"
            :aria-label="`${tile.item.name}: ${formatChange(tile.item.change)}`"
            @pointermove="onPointerMove($event, tile)"
            @pointerleave="clearHover(tile)"
            @focus="onFocus(tile)"
            @blur="clearHover(tile)"
          >
            <template v-if="tileDetail(tile) !== 'none'">
              <img
                v-if="tileDetail(tile) === 'full' && tile.item.image"
                :src="tile.item.image"
                alt=""
                class="mb-0.5 object-contain drop-shadow"
                :class="tile.rect.h > 120 && tile.rect.w > 120 ? 'size-9' : 'size-6'"
                loading="lazy"
              >
              <span
                v-if="tileDetail(tile) !== 'change'"
                class="block w-full truncate leading-tight font-medium"
                :class="nameSize(tile)"
              >{{ tile.item.name }}</span>
              <span
                class="block text-[11px] leading-tight font-semibold tabular-nums opacity-90"
                :class="tileDetail(tile) === 'full' ? 'text-xs' : ''"
              >{{ formatChange(tile.item.change) }}</span>
            </template>
          </NuxtLink>
          <div
            v-else
            class="absolute flex items-center justify-center overflow-hidden px-1 text-center text-[11px] text-white/80"
            :style="tileStyle(tile)"
            tabindex="0"
            role="img"
            :aria-label="t('marketMap.othersCount', { count: tile.others?.length ?? 0 })"
            @pointermove="onPointerMove($event, tile)"
            @pointerleave="clearHover(tile)"
            @focus="onFocus(tile)"
            @blur="clearHover(tile)"
          >
            <span
              v-if="tile.rect.w >= 40 && tile.rect.h >= 18"
              class="truncate"
            >{{ t('marketMap.othersShort', { count: tile.others?.length ?? 0 }) }}</span>
          </div>
        </template>

        <div
          v-if="hovered"
          class="pointer-events-none absolute z-20 border border-default bg-default p-3 text-default shadow-lg"
          :style="cardStyle"
        >
          <template v-if="hovered.kind === 'item' && hovered.item">
            <div class="flex items-center gap-2">
              <img
                v-if="hovered.item.image"
                :src="hovered.item.image"
                alt=""
                class="size-8 shrink-0 object-contain"
              >
              <div class="min-w-0">
                <p class="truncate text-sm font-semibold text-highlighted">
                  {{ hovered.item.name }}
                </p>
                <p
                  v-if="hovered.item.hint || hovered.item.group"
                  class="truncate text-[11px] text-dimmed"
                >
                  {{ [hovered.item.hint, hovered.item.group].filter(Boolean).join(' · ') }}
                </p>
              </div>
            </div>
            <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              <dt class="text-muted">
                {{ t('marketMap.cardChange') }}
              </dt>
              <dd
                class="text-right font-semibold tabular-nums"
                :class="changeClass(hovered.item.change)"
              >
                {{ hovered.item.change === undefined ? t('marketMap.noChange') : formatChange(hovered.item.change) }}
              </dd>
              <dt class="text-muted">
                {{ t('marketMap.cardRate') }}
              </dt>
              <dd class="text-right text-highlighted tabular-nums">
                <ConvertedMark
                  :conversion="hovered.item.conversion"
                  :item-name="hovered.item.name"
                  :target-name="targetName"
                  plain
                />
                {{ rateLabel(hovered.item) }}
              </dd>
              <template v-if="sizeLabel(hovered.item)">
                <dt class="text-muted">
                  {{ metric === 'volume' ? t('marketMap.cardVolume') : metric === 'ggg' ? t('marketMap.cardGggVolume') : t('marketMap.cardListings') }}
                </dt>
                <dd class="text-right text-toned tabular-nums">
                  {{ sizeLabel(hovered.item) }}
                </dd>
              </template>
              <template v-if="hovered.item.gggStock !== undefined">
                <dt class="text-muted">
                  {{ t('marketMap.cardGggStock') }}
                </dt>
                <dd class="text-right text-toned tabular-nums">
                  {{ t('marketMap.gggStockValue', { value: compact.format(hovered.item.gggStock) }) }}
                </dd>
              </template>
              <template v-if="hovered.item.gggSwing !== undefined">
                <dt class="text-muted">
                  {{ t('marketMap.cardGggSwing') }}
                </dt>
                <dd class="text-right text-toned tabular-nums">
                  {{ formatSwing(hovered.item.gggSwing) }}
                </dd>
              </template>
              <dt class="text-muted">
                {{ t('marketMap.cardShare') }}
              </dt>
              <dd class="text-right text-toned tabular-nums">
                {{ percent.format(hovered.share) }}
              </dd>
            </dl>
            <p
              v-if="hovered.item.conversion"
              class="mt-2 text-[11px] leading-4 text-dimmed"
            >
              ≈ {{ origin(hovered.item.conversion, { itemName: hovered.item.name, targetName }) }}
            </p>
          </template>
          <template v-else>
            <p class="text-sm font-semibold text-highlighted">
              {{ t('marketMap.othersCount', { count: hovered.others?.length ?? 0 }) }}
            </p>
            <p class="mt-0.5 text-[11px] text-dimmed">
              {{ t('marketMap.othersHint') }}
            </p>
            <ul class="mt-2 space-y-0.5 text-xs">
              <li
                v-for="item in othersPreview"
                :key="item.id"
                class="flex justify-between gap-3"
              >
                <span class="truncate text-toned">{{ item.name }}</span>
                <span
                  class="shrink-0 tabular-nums"
                  :class="changeClass(item.change)"
                >{{ formatChange(item.change) }}</span>
              </li>
              <li
                v-if="(hovered.others?.length ?? 0) > othersPreview.length"
                class="text-dimmed"
              >
                {{ t('marketMap.othersMore', { count: (hovered.others?.length ?? 0) - othersPreview.length }) }}
              </li>
            </ul>
          </template>
        </div>
      </template>
    </div>

    <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-muted">
      <div
        class="flex items-center gap-2"
        role="img"
        :aria-label="t('marketMap.legendLabel', { cap: changeCap })"
      >
        <span class="tabular-nums">−{{ changeCap }} %</span>
        <div class="flex">
          <span
            v-for="step in legendSteps"
            :key="step.key"
            class="h-3 w-5"
            :style="{ backgroundColor: step.color }"
          />
        </div>
        <span class="tabular-nums">+{{ changeCap }} %</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span
          class="h-3 w-5"
          :style="{ backgroundColor: MARKET_MAP_COLORS.missing }"
        />
        <span>{{ t('marketMap.legendMissing') }}</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span
          class="h-3 w-5"
          :style="{ backgroundColor: MARKET_MAP_COLORS.others, backgroundImage: OTHERS_PATTERN }"
        />
        <span>{{ t('marketMap.legendOthers') }}</span>
      </div>
    </div>
  </div>
</template>
