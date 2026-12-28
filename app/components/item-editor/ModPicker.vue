<script setup lang="ts">
import { MAX_TRADE_STATS } from '~~/shared/utils/tradeQuery'
import { useTradeStats } from '~/composables/useTradeStats'
import { addRow, isStatRow, LABEL_ROWS, labelRow, statRow, type ItemEditorState } from '~/utils/itemEditor'
import type { ItemModKind } from '~/utils/itemText'
import { searchItems } from '~/utils/itemSearch'

const state = defineModel<ItemEditorState>({ required: true })
const { t } = useI18n()
const { data, failed, load } = useTradeStats()

/** The list has thousands of entries; more words narrow it down. */
const MAX_RESULTS = 60

const search = ref('')
const open = ref(false)
watch(open, value => value && void load())

const full = computed(() => state.value.rows.filter(row => isStatRow(row) && !row.hidden).length >= MAX_TRADE_STATS)

const labelOptions = computed(() => {
  const used = new Set(state.value.rows.filter(row => !row.hidden).map(row => row.key))
  return LABEL_ROWS
    .filter(({ group, label }) => !used.has(`${group}.${label}`))
    .map(({ group, label }) => ({
      label: t(`itemEditor.filters.${label}`),
      value: `${group}.${label}`,
      description: t(`itemEditor.groups.${group}`)
    }))
})
/**
 * Searched without the value at the start, so "armour" finds `# to Armour` first, and with the other wordings of the
 * stat. Short texts first: `# to maximum Life` before its variations.
 */
const statOptions = computed(() => (data.value?.stats ?? [])
  .map((stat, index) => ({ label: stat.text.replace(/^#%? (?:to )?/, ''), index, description: [stat.text, ...stat.aliases].join(' ') }))
  .sort((a, b) => a.label.length - b.label.length))

const results = computed(() => {
  if (!search.value.trim()) return labelOptions.value
  const stats = searchItems(statOptions.value, search.value).slice(0, MAX_RESULTS).map(({ index }) => {
    const { text, origins } = data.value!.stats[index]!
    const kinds = Object.keys(origins) as ItemModKind[]
    return { label: text, value: `stat.${index}`, description: kinds.map(kind => t(`itemEditor.kinds.${kind}`)).join(', ') }
  })
  return [...searchItems(labelOptions.value, search.value), ...stats]
})
const emptyText = computed(() => {
  if (failed.value) return t('itemEditor.statsFailed')
  if (!data.value) return t('common.loading')
  return search.value.trim() ? t('itemEditor.noMatch', { term: search.value }) : t('itemEditor.addHint')
})

function add(value: string | undefined) {
  if (!value) return
  const entry = LABEL_ROWS.find(({ group, label }) => `${group}.${label}` === value)
  const stat = data.value?.stats[Number(value.slice(5))]
  if (entry) state.value = addRow(state.value, labelRow(entry.group, entry.label))
  else if (stat) state.value = addRow(state.value, statRow(stat, state.value.rows))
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
    :disabled="full"
    :loading="open && !data && !failed"
    :search-input="{ placeholder: t('itemEditor.addPlaceholder') }"
    :aria-label="t('itemEditor.add')"
    :ui="{ itemLabel: 'whitespace-pre-line break-words', itemDescription: 'whitespace-normal' }"
    class="w-full"
    @update:model-value="add($event)"
  >
    <template #default>
      <span class="truncate text-muted">{{ full ? t('itemEditor.limitReached', { count: MAX_TRADE_STATS }) : t('itemEditor.add') }}</span>
    </template>
    <template #empty>
      {{ emptyText }}
    </template>
  </USelectMenu>
</template>
