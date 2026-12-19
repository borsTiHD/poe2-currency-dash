<script setup lang="ts">
import { useMiniView } from '~/composables/useMiniView'
import { formatChange, formatRateDisplay } from '~/utils/rates'
import type { WatchlistRow } from '~/utils/watchlist'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const toast = useToast()

const {
  options,
  league,
  range,
  invert,
  target,
  rows,
  ready,
  fetchedAt,
  refetchIntervalMs
} = useMiniView()

const transparent = computed(() => options.value.transparent)
const overlayScope = 'dark mini-shadow'

function toggleBackground() {
  const query = { ...route.query }
  if (transparent.value) delete query.bg
  else query.bg = 'transparent'
  void router.replace({ query })
}

async function copyLink() {
  try {
    if (!navigator.clipboard) throw new Error('Clipboard unavailable')
    await navigator.clipboard.writeText(window.location.href)
    toast.add({ title: t('mini.linkCopied'), color: 'success' })
  } catch {
    toast.add({ title: t('mini.copyFailed'), color: 'error' })
  }
}
const visibleRows = computed(() => rows.value.filter(row => row.status !== 'missing'))
const missingCount = computed(() => rows.value.length - visibleRows.value.length)
const hasEntries = computed(() => rows.value.length > 0)

const updatedLabel = computed(() => fetchedAt.value
  ? new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit' }).format(fetchedAt.value)
  : null)
const refreshMinutes = computed(() => Math.round(refetchIntervalMs.value / 60_000))

function rangeLabel(): string {
  return t(`portfolio.ranges.${range.value}`)
}

function changeClass(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}

function trendIcon(row: WatchlistRow): string {
  const value = row.change
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'i-lucide-minus'
  return value > 0 ? 'i-lucide-trending-up' : 'i-lucide-trending-down'
}

useHead(() => ({
  htmlAttrs: { class: transparent.value ? 'mini-transparent' : '' },
  meta: [{ name: 'robots', content: 'noindex' }]
}))

useSeoMeta({
  title: () => t('meta.miniTitle'),
  description: () => t('meta.miniDescription')
})
</script>

<template>
  <div
    :class="[transparent ? overlayScope : 'bg-default', 'group/mini relative min-h-screen p-2 text-default']"
  >
    <div class="absolute top-1 right-1 z-10 flex gap-0.5 opacity-0 transition-opacity group-hover/mini:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
      <UTooltip :text="transparent ? t('mini.bgSolid') : t('mini.bgTransparent')">
        <UButton
          color="neutral"
          variant="soft"
          size="xs"
          :icon="transparent ? 'i-lucide-square' : 'i-lucide-square-dashed'"
          :aria-label="transparent ? t('mini.bgSolid') : t('mini.bgTransparent')"
          :aria-pressed="transparent"
          @click="toggleBackground"
        />
      </UTooltip>
      <UTooltip :text="t('mini.copyLink')">
        <UButton
          color="neutral"
          variant="soft"
          size="xs"
          icon="i-lucide-link"
          :aria-label="t('mini.copyLink')"
          @click="copyLink"
        />
      </UTooltip>
    </div>
    <div
      v-if="!ready || (hasEntries && !league)"
      class="space-y-1.5"
    >
      <USkeleton
        v-for="row in 3"
        :key="row"
        class="h-7 w-full"
      />
    </div>

    <div
      v-else-if="!hasEntries"
      class="mx-auto max-w-sm space-y-2 p-4 text-center text-xs text-muted"
    >
      <p class="text-sm font-medium text-highlighted">
        {{ t('mini.emptyTitle') }}
      </p>
      <p>{{ options.source === 'watchlist' ? t('mini.emptyWatchlist') : t('mini.emptyItems') }}</p>
      <p class="font-mono text-[11px] text-dimmed">
        /mini?items=Currency:divine,Currency:exalted&amp;target=chaos
      </p>
      <UButton
        to="/watchlist"
        color="primary"
        variant="outline"
        size="xs"
        icon="i-lucide-star"
        :label="t('header.watchlist')"
      />
    </div>

    <template v-else>
      <ul class="max-w-lg space-y-0.5">
        <li
          v-for="row in visibleRows"
          :key="row.key"
          class="flex items-center gap-2 px-1 py-1"
        >
          <img
            v-if="row.image"
            :src="row.image"
            :alt="row.name"
            class="size-6 shrink-0 object-contain"
          >
          <UIcon
            v-else
            name="i-lucide-coins"
            class="size-5 shrink-0 text-dimmed"
          />
          <span class="min-w-0 flex-1 truncate text-sm font-medium text-highlighted">{{ row.name }}</span>

          <template v-if="row.status === 'ok'">
            <span class="flex shrink-0 items-center gap-1 whitespace-nowrap">
              <span class="text-sm font-semibold text-highlighted tabular-nums">{{ formatRateDisplay(row.rate) }}</span>
              <img
                v-if="!invert && target.image"
                :src="target.image"
                :alt="target.name"
                :title="target.name"
                class="size-4 object-contain"
              >
            </span>
            <span
              class="flex w-20 shrink-0 items-center justify-end gap-1 text-sm font-semibold tabular-nums"
              :class="changeClass(row.change)"
            >
              <UIcon
                :name="trendIcon(row)"
                class="size-4 shrink-0"
              />
              {{ formatChange(row.change) }}
            </span>
          </template>
          <USkeleton
            v-else-if="row.status === 'loading'"
            class="h-4 w-28"
          />
          <span
            v-else
            class="text-xs text-muted"
          >{{ t('watchlist.statusError') }}</span>
        </li>
      </ul>

      <p class="mt-1.5 flex max-w-lg flex-wrap items-center gap-x-1.5 px-1 text-[11px] text-dimmed">
        <span>{{ invert ? t('mini.unitInverted', { target: target.name }) : t('mini.unit', { target: target.name }) }}</span>
        <span>· {{ rangeLabel() }}</span>
        <span v-if="updatedLabel">· {{ t('mini.updated', { time: updatedLabel, minutes: refreshMinutes }) }}</span>
        <span v-if="missingCount">· {{ t('mini.missing', { count: missingCount, league }) }}</span>
      </p>
    </template>
  </div>
</template>

<style scoped>
.mini-shadow {
  text-shadow: 0 1px 2px rgb(0 0 0 / 0.85), 0 0 6px rgb(0 0 0 / 0.6);
}
</style>
