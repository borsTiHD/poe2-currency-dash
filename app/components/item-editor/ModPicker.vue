<script setup lang="ts">
import type { ModAffix, ModTierTable } from '~~/shared/utils/modTiers'
import { useTradeStats } from '~/composables/useTradeStats'
import type { EditorLabel } from '~/utils/itemEditor'
import type { ItemModKind } from '~/utils/itemText'
import { searchItems } from '~/utils/itemSearch'
import { labelTheme, MOD_THEMES, modTheme, type ModTheme } from '~/utils/modThemes'
import { statLadders, tierRange, TOTAL_TIER_STATS } from '~/utils/modTiers'
import type { TradeStat } from '~/utils/tradeStatMatch'

/** Finds a mod, or one of the values next to them, and only says which one it was. */
const props = defineProps<{
  /** Values that can be chosen as well, e.g. totals. They replace the mods that are part of them. */
  labels?: readonly EditorLabel[]
  /** Mods to choose from, all when it is missing. */
  offered?: ReadonlySet<TradeStat>
  /** Why nothing more can be added. */
  blocked?: string
  /** What is added. */
  title: string
  /** Mods that exist on this item class come first. */
  itemClass?: string
  tiers?: ModTierTable | null
}>()

const emit = defineEmits<{ pickLabel: [entry: EditorLabel], pickStat: [stat: TradeStat] }>()
const { t, locale } = useI18n()
const { data, failed, load } = useTradeStats()

/** The list has thousands of entries; more words narrow it down. */
const MAX_RESULTS = 60

const search = ref('')
const open = ref(false)
watch(open, value => value && void load())

const themed = (theme: ModTheme) => ({ icon: MOD_THEMES[theme].icon, ui: { itemLeadingIcon: MOD_THEMES[theme].color } })

const labelOptions = computed(() => (props.labels ?? []).map(({ group, label }) => ({
  label: t(`itemEditor.filters.${label}`),
  value: `${group}.${label}`,
  description: t(`itemEditor.groups.${group}`),
  ...themed(labelTheme(label))
})))
/**
 * Searched without the value at the start, so "armour" finds `# to Armour` first, and with the other wordings of the
 * stat. Short texts first: `# to maximum Life` before its variations.
 */
const statOptions = computed(() => (data.value?.stats ?? [])
  .map((stat, index) => ({ stat, label: stat.text.replace(/^#%? (?:to )?/, ''), index, description: [stat.text, ...stat.aliases].join(' ') }))
  .filter(({ stat }) => !props.offered || props.offered.has(stat))
  .sort((a, b) => a.label.length - b.label.length))

const AFFIXES: ModAffix[] = ['prefix', 'suffix']
/** Prefixes and suffixes of the item class by their place in the stat list. */
const classLadders = computed(() => new Map((data.value?.stats ?? []).flatMap(({ origins }, index) => {
  const ladders = statLadders(Object.values(origins).flat(), props.itemClass, props.tiers ?? null)
  return ladders.length ? [[index, ladders] as const] : []
})))
const TOTAL_IDS = new Set(Object.values(TOTAL_TIER_STATS).map(stat => `explicit.${stat}`))

function statOption(index: number) {
  const { text, origins } = data.value!.stats[index]!
  const ladders = classLadders.value.get(index)
  return {
    label: text,
    value: `stat.${index}`,
    ...themed(modTheme(text, origins.skill && !origins.explicit ? 'skill' : undefined)),
    description: ladders
      ? ladders.map(({ affix, tiers }) => t(`itemEditor.tiers.${affix}Best`, { range: tierRange(tiers[0]!, locale.value) })).join(' · ')
      : (Object.keys(origins) as ItemModKind[]).map(kind => t(`itemEditor.kinds.${kind}`)).join(', ')
  }
}

interface PickerOption { label: string, type?: 'label', value?: string, description?: string, icon?: string, ui?: { itemLeadingIcon: string } }
const heading = (label: string): PickerOption => ({ type: 'label', label })

const results = computed<PickerOption[][]>(() => {
  if (!search.value.trim()) {
    // Life, resistances and attributes are already offered as totals.
    const indexes = statOptions.value.map(({ index }) => index)
      .filter(index => classLadders.value.has(index) && !(props.labels && data.value!.stats[index]!.origins.explicit?.some(id => TOTAL_IDS.has(id))))
    const affixes = AFFIXES.map(affix => ({ affix, options: indexes.filter(index => classLadders.value.get(index)![0]!.affix === affix).map(statOption) }))
    return [
      ...(props.labels ? [labelOptions.value] : []),
      ...affixes.filter(({ options }) => options.length).map(({ affix, options }) => [heading(t(`itemEditor.tiers.${affix}List`, { name: props.itemClass ?? '' })), ...options])
    ]
  }
  const found = searchItems(statOptions.value, search.value).map(({ index }) => index)
  const fitting = found.filter(index => classLadders.value.has(index)).slice(0, MAX_RESULTS)
  const others = found.filter(index => !classLadders.value.has(index)).slice(0, MAX_RESULTS - fitting.length)
  return [
    searchItems(labelOptions.value, search.value),
    fitting.length ? [heading(t('itemEditor.tiers.fitting', { name: props.itemClass ?? '' })), ...fitting.map(statOption)] : [],
    others.length ? [...(fitting.length ? [heading(t('itemEditor.tiers.others'))] : []), ...others.map(statOption)] : []
  ].filter(group => group.length)
})
const emptyText = computed(() => {
  if (failed.value) return t('itemEditor.statsFailed')
  if (!data.value) return t('common.loading')
  return search.value.trim() ? t('itemEditor.noMatch', { term: search.value }) : t('itemEditor.addHint')
})

function pick(value: string | undefined) {
  if (!value) return
  const entry = props.labels?.find(({ group, label }) => `${group}.${label}` === value)
  const stat = data.value?.stats[Number(value.slice(5))]
  if (entry) emit('pickLabel', entry)
  else if (stat) emit('pickStat', stat)
}
</script>

<template>
  <USelectMenu
    v-model:open="open"
    v-model:search-term="search"
    :model-value="undefined"
    :items="results"
    value-key="value"
    label-key="label"
    ignore-filter
    icon="i-lucide-plus"
    :disabled="Boolean(blocked)"
    :loading="open && !data && !failed"
    :search-input="{ placeholder: t('itemEditor.addPlaceholder') }"
    :aria-label="title"
    :ui="{ itemLabel: 'whitespace-pre-line break-words', itemDescription: 'whitespace-normal' }"
    class="w-full"
    @update:model-value="pick($event)"
  >
    <template #default>
      <span class="truncate text-muted">{{ blocked ?? title }}</span>
    </template>
    <template #empty>
      {{ emptyText }}
    </template>
  </USelectMenu>
</template>
