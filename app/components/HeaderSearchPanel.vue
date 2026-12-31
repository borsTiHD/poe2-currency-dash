<script setup lang="ts">
import type { CommandPaletteGroup, CommandPaletteItem } from '@nuxt/ui'
import type { ExchangeType } from '~~/shared/types/poe'
import { QUICK_PICK_CURRENCY_IDS } from '~~/shared/types/constants'
import { useLeagues } from '~/composables/usePoeApi'
import { useItemPicker, type ItemPickerOption } from '~/composables/useItemPicker'
import { chartRangeOf, loadDashboardSettings } from '~/composables/useDashboardSettings'
import { MAX_SEARCH_RESULTS, addRecentItem, parseRecentItems, searchView } from '~/utils/globalSearch'
import { resolveLeague } from '~/utils/leagues'
import { highlightParts, searchItems } from '~/utils/itemSearch'
import { currencyDetailLink } from '~/utils/routes'
import { serializeWatchlist, watchlistKey, type WatchlistEntry } from '~/utils/watchlist'

/** Content of the header search dialog; mounted only while it is open, so nothing loads before the first use. */
const emit = defineEmits<{ close: [] }>()

const RECENT_STORAGE_KEY = 'poe2-dashboard:recent-items:v1'

const { t } = useI18n()
const route = useRoute()
const search = ref('')
const root = useTemplateRef<HTMLElement>('root')

const stored = loadDashboardSettings()
const view = searchView(route, {
  league: stored.league,
  range: stored.range && chartRangeOf(stored.range),
  invert: stored.invertRate,
  amount: stored.targetAmount
})
const leaguesQuery = useLeagues()
const league = computed(() => leaguesQuery.data.value || leaguesQuery.isError.value
  ? resolveLeague(view.league, leaguesQuery.data.value)
  : '')

const picker = useItemPicker(league)
const { type, options, unsearchableTypes, categoryOptions } = picker
picker.used.value = true
const allCategories = computed(() => type.value === 'all')
const loading = computed(() => picker.loading.value || leaguesQuery.isLoading.value)

const { entries: watchlist } = useWatchlist()
const recent = ref(readRecent())

function readRecent(): WatchlistEntry[] {
  try {
    return parseRecentItems(localStorage.getItem(RECENT_STORAGE_KEY))
  } catch {
    return []
  }
}

function rememberItem(entry: WatchlistEntry) {
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, serializeWatchlist(addRecentItem(readRecent(), entry)))
  } catch {
    // ignore storage errors (private mode/quota)
  }
}

const knownOptions = computed(() => new Map(options.value.map(option => [option.value, option])))
const matches = computed(() => searchItems(options.value, search.value))

function toItem(entry: WatchlistEntry, description?: string): CommandPaletteItem {
  const label = entry.name ?? entry.id
  return {
    label,
    description,
    ...(entry.image ? { avatar: { src: entry.image, alt: '', loading: 'lazy' as const, size: 'sm' as const } } : { icon: 'i-lucide-package' }),
    to: currencyDetailLink(entry.id, { ...view, league: league.value || view.league, type: entry.type }),
    onSelect: (event: Event) => {
      rememberItem(entry)
      const original = (event as CustomEvent<{ originalEvent?: MouseEvent }>).detail?.originalEvent
      if (original?.ctrlKey || original?.metaKey || original?.shiftKey) return
      emit('close')
    }
  }
}

function fromOption(option: ItemPickerOption): CommandPaletteItem {
  return toItem({ type: option.itemType, id: option.itemId, name: option.label, image: option.image }, option.description)
}

function fromEntry(entry: WatchlistEntry): CommandPaletteItem {
  const option = knownOptions.value.get(watchlistKey(entry))
  return option ? fromOption(option) : toItem(entry, t(`categories.${entry.type}`))
}

const suggestions = computed(() => {
  const recentKeys = new Set(recent.value.map(watchlistKey))
  const saved = watchlist.value.filter(entry => !recentKeys.has(watchlistKey(entry)))
  const groups: Array<{ id: string, label: string, items: CommandPaletteItem[] }> = [
    { id: 'recent', label: t('globalSearch.recent'), items: recent.value.map(fromEntry) },
    { id: 'watchlist', label: t('globalSearch.watchlist'), items: saved.map(fromEntry) }
  ]
  if (!recent.value.length && !saved.length) {
    const popular = [...new Set(QUICK_PICK_CURRENCY_IDS)]
      .map(id => knownOptions.value.get(watchlistKey({ type: 'Currency', id })))
      .filter(option => option !== undefined)
    groups.push({ id: 'popular', label: t('globalSearch.popular'), items: popular.map(fromOption) })
  }
  return groups.filter(group => group.items.length)
})

const groups = computed<CommandPaletteGroup[]>(() => {
  if (allCategories.value && !search.value.trim()) return suggestions.value.map(group => ({ ...group, ignoreFilter: true }))
  const total = matches.value.length
  return [{
    id: 'results',
    label: total > MAX_SEARCH_RESULTS
      ? t('globalSearch.resultsMore', { shown: MAX_SEARCH_RESULTS, total })
      : t('globalSearch.results'),
    items: matches.value.slice(0, MAX_SEARCH_RESULTS).map(fromOption),
    ignoreFilter: true
  }]
})

const emptyText = computed(() => {
  if (loading.value) return t('portfolio.itemsLoading')
  if (picker.error.value) return t(allCategories.value ? 'globalSearch.error' : 'globalSearch.errorCategory')
  if (!options.value.length) return t(allCategories.value ? 'globalSearch.empty' : 'globalSearch.emptyCategory')
  if (search.value.trim()) return t('portfolio.itemsNoMatch', { term: search.value.trim() })
  return t('globalSearch.start')
})

const placeholder = computed(() => allCategories.value
  ? t('globalSearch.placeholder')
  : t('globalSearch.placeholderCategory', { category: t(`categories.${type.value as ExchangeType}`) }))

const unsearchableText = computed(() => {
  const [first, ...more] = unsearchableTypes.value
  if (!first || !options.value.length) return ''
  return more.length
    ? t('globalSearch.unsearchable', { count: more.length + 1 })
    : t('globalSearch.unsearchableOne', { category: t(`categories.${first}`) })
})

const inputProps = computed(() => ({
  'aria-label': t('globalSearch.open'),
  'autocomplete': 'off',
  'autocapitalize': 'off',
  'spellcheck': false,
  'enterkeyhint': 'go'
}))

/** Back to typing after choosing a category; the select returns the focus to itself first. */
function onCategoryOpen(open: boolean) {
  if (!open) setTimeout(() => root.value?.querySelector('input')?.focus())
}
</script>

<template>
  <div
    ref="root"
    class="flex min-h-0 flex-1 flex-col"
  >
    <UCommandPalette
      v-model:search-term="search"
      :groups="groups"
      :fuse="{ resultLimit: MAX_SEARCH_RESULTS }"
      :loading="loading"
      :placeholder="placeholder"
      :input="inputProps"
      close
      class="min-h-0 flex-1"
      :ui="{
        input: 'shrink-0',
        footer: 'flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-default px-3 py-2',
        content: 'order-last min-h-0 flex-1 border-b-0',
        viewport: 'overscroll-contain',
        item: 'items-center gap-2.5 px-2 py-2 before:rounded-none data-highlighted:not-data-disabled:before:bg-accented',
        itemLeadingAvatar: 'rounded-none bg-transparent',
        itemLeadingIcon: 'mx-1',
        itemDescription: 'text-xs',
        label: 'px-2 font-condensed text-[11px] tracking-[0.06em] text-primary',
        empty: 'px-6'
      }"
      @update:open="emit('close')"
    >
      <template #item-label="{ item }">
        <span class="text-highlighted">
          <template
            v-for="(part, index) in highlightParts(item.label ?? '', search)"
            :key="index"
          >
            <mark
              v-if="part.match"
              class="bg-primary/15 text-primary"
            >{{ part.text }}</mark>
            <template v-else>{{ part.text }}</template>
          </template>
        </span>
      </template>

      <template #item-description="{ item }">
        <span>
          <template
            v-for="(part, index) in highlightParts(item.description ?? '', search)"
            :key="index"
          >
            <mark
              v-if="part.match"
              class="bg-primary/15 text-primary"
            >{{ part.text }}</mark>
            <template v-else>{{ part.text }}</template>
          </template>
        </span>
      </template>

      <template #empty>
        {{ emptyText }}
      </template>

      <template #footer>
        <USelectMenu
          v-model="type"
          :items="categoryOptions"
          value-key="value"
          label-key="label"
          size="sm"
          icon="i-lucide-layers"
          class="w-52 max-w-full"
          :aria-label="t('globalSearch.category')"
          @update:open="onCategoryOpen"
        />
        <span
          v-if="league"
          class="min-w-0 truncate text-xs text-muted"
        >{{ t('globalSearch.league', { league }) }}</span>
        <p
          v-if="unsearchableText"
          class="basis-full text-xs text-dimmed"
        >
          {{ unsearchableText }}
        </p>
      </template>
    </UCommandPalette>
  </div>
</template>
