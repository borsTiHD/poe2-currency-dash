<script setup lang="ts">
import type { PortfolioPosition } from '~/utils/portfolio'
import { useStashImport, type StashImportResult } from '~/composables/useStashImport'
import { searchItems } from '~/utils/itemSearch'
import type { StashImportRow } from '~/utils/stashImport'
import { portfolioKey } from '~/utils/portfolio'

const props = defineProps<{
  league: string
  positions: PortfolioPosition[]
}>()
const emit = defineEmits<{ apply: [result: StashImportResult] }>()

const { t, locale } = useI18n()
const { formatDateTime } = useLocalDateTime()
const open = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const itemSearch = ref('')

const {
  status,
  layoutId,
  lastScanAt,
  rows,
  cutOuts,
  loading,
  pricesError,
  picker,
  selectedCount,
  changeCount,
  read,
  reset,
  edit,
  amountOf,
  itemKeyOf,
  changeOf,
  deltaOf,
  isSelected,
  apply
} = useStashImport(toRef(props, 'league'), toRef(props, 'positions'))

const GROUPS = ['more', 'less', 'unknown', 'same'] as const
const groups = computed(() => GROUPS
  .map(id => ({ id, rows: rows.value.filter(row => row.kind === id) }))
  .filter(group => group.rows.length > 0))
const uncertainCount = computed(() => rows.value.filter(row => row.uncertain).length)
const { options: pickerOptions, loading: pickerLoading, used: pickerUsed } = picker
const itemOptions = computed(() => searchItems(pickerOptions.value, itemSearch.value))
/** Items recognized in a free slot are shown before the item list is loaded for a search. */
function optionsFor(row: StashImportRow) {
  const item = row.item
  if (!item || pickerOptions.value.length) return itemOptions.value
  return [{ label: item.name ?? item.id, value: portfolioKey(item), avatar: item.image ? { src: item.image, alt: '' } : undefined }]
}
const problem = computed(() => {
  if (status.value === 'invalidImage' || status.value === 'notFound') return t(`portfolio.stash.${status.value}`)
  return pricesError.value ? t('portfolio.stash.pricesError') : null
})

function start(file: Blob) {
  open.value = true
  void read(file)
}

function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) start(file)
}

/** A picture pasted anywhere on the page; text keeps going into the focused field. */
function onPaste(event: ClipboardEvent) {
  const file = Array.from(event.clipboardData?.files ?? []).find(item => item.type.startsWith('image/'))
  if (!file || !props.league) return
  event.preventDefault()
  start(file)
}

onMounted(() => window.addEventListener('paste', onPaste))
onBeforeUnmount(() => window.removeEventListener('paste', onPaste))

watch(open, (value) => {
  if (!value) reset()
})
// The rows belong to the league they were compared with.
watch(() => props.league, () => {
  open.value = false
})

function onItemOpen(value: boolean) {
  itemSearch.value = ''
  if (value) pickerUsed.value = true
}

function accept() {
  const result = apply()
  if (result) emit('apply', result)
  open.value = false
}

function hint(row: StashImportRow): string | null {
  if (row.slot?.name && !row.item) return t('portfolio.stash.noPrice')
  if (row.slot && row.count === null) return t('portfolio.stash.unreadable')
  return row.uncertain ? t('portfolio.stash.uncertain') : null
}

function deltaText(row: StashImportRow): string {
  const delta = deltaOf(row)
  return delta ? delta.toLocaleString(locale.value, { signDisplay: 'always' }) : ''
}

function deltaClass(row: StashImportRow): string {
  return (deltaOf(row) ?? 0) > 0 ? 'text-success' : 'text-error'
}
</script>

<template>
  <div>
    <UButton
      color="neutral"
      variant="ghost"
      size="sm"
      icon="i-lucide-scan-line"
      :label="t('portfolio.stash.button')"
      :disabled="!league"
      @click="open = true"
    />
    <input
      ref="fileInput"
      type="file"
      accept="image/*"
      class="hidden"
      @change="onFile"
    >
    <UModal
      v-model:open="open"
      :title="t('portfolio.stash.title')"
      :description="t('portfolio.stash.description', { league })"
      :ui="{ content: 'sm:max-w-2xl', header: 'shrink-0 py-3', footer: 'flex-wrap justify-end' }"
    >
      <template #body>
        <div class="space-y-5">
          <UAlert
            v-if="problem"
            color="warning"
            variant="subtle"
            icon="i-lucide-triangle-alert"
            :description="problem"
          />
          <div
            v-if="loading"
            class="space-y-2"
          >
            <USkeleton
              v-for="row in 5"
              :key="row"
              class="h-11 w-full"
            />
          </div>
          <div
            v-else-if="status !== 'ready'"
            class="space-y-3 text-sm text-muted"
          >
            <ol class="list-decimal space-y-1.5 pl-5">
              <li>{{ t('portfolio.stash.step1') }}</li>
              <li>{{ t('portfolio.stash.step2') }}</li>
              <li>{{ t('portfolio.stash.step3') }}</li>
            </ol>
            <p class="text-xs">
              {{ t('portfolio.stash.privacy') }}
            </p>
          </div>
          <template v-else>
            <p
              v-if="layoutId && !problem"
              class="text-sm text-muted"
            >
              <span class="font-medium text-highlighted">{{ t(`portfolio.stash.tabs.${layoutId}`) }}</span>
              · {{ lastScanAt
                ? t('portfolio.stash.comparedWithScan', { time: formatDateTime(lastScanAt, { dateStyle: 'medium', timeStyle: 'short' }) })
                : t('portfolio.stash.comparedWithPortfolio') }}
            </p>
            <p
              v-if="uncertainCount"
              class="text-sm text-warning"
            >
              {{ t('portfolio.stash.uncertainCount', { count: uncertainCount }) }}
            </p>
            <p
              v-if="layoutId && !problem && !rows.length"
              class="text-sm text-muted"
            >
              {{ t('portfolio.stash.empty') }}
            </p>
            <section
              v-for="group in groups"
              :key="group.id"
              class="space-y-1"
            >
              <h3 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
                {{ t(`portfolio.stash.groups.${group.id}`) }}
                <span class="font-normal text-dimmed">{{ group.rows.length }}</span>
              </h3>
              <p
                v-if="group.id === 'less' || group.id === 'unknown'"
                class="text-xs text-muted"
              >
                {{ t(`portfolio.stash.groupHints.${group.id}`) }}
              </p>
              <ul class="divide-y divide-(--ui-border-muted)">
                <li
                  v-for="row in group.rows"
                  :key="row.key"
                  class="flex items-center gap-3 py-1.5"
                >
                  <UCheckbox
                    :model-value="isSelected(row)"
                    :disabled="!changeOf(row)"
                    :aria-label="t('portfolio.stash.accept', { name: row.name ?? t('portfolio.stash.freeSlot') })"
                    @update:model-value="edit(row, { selected: $event === true })"
                  />
                  <img
                    v-if="cutOuts[row.key]"
                    :src="cutOuts[row.key]"
                    alt=""
                    class="size-11 shrink-0"
                  >
                  <img
                    v-else-if="row.item?.image"
                    :src="row.item.image"
                    alt=""
                    class="size-11 shrink-0 object-contain p-1.5"
                  >
                  <div class="min-w-0 flex-1">
                    <USelectMenu
                      v-if="row.slot && !row.slot.name"
                      v-model:search-term="itemSearch"
                      :model-value="itemKeyOf(row)"
                      :items="optionsFor(row)"
                      value-key="value"
                      label-key="label"
                      ignore-filter
                      virtualize
                      size="sm"
                      :loading="pickerLoading"
                      :placeholder="t('portfolio.itemPlaceholder')"
                      :search-input="{ placeholder: t('portfolio.itemSearch') }"
                      :aria-label="t('portfolio.itemPlaceholder')"
                      class="w-full"
                      @update:open="onItemOpen"
                      @update:model-value="edit(row, { itemKey: $event, selected: true })"
                    />
                    <span
                      v-else
                      class="block text-sm font-medium text-highlighted"
                    >{{ row.name }}</span>
                    <span
                      v-if="hint(row)"
                      class="block text-xs text-warning"
                    >{{ hint(row) }}</span>
                  </div>
                  <span
                    v-if="deltaText(row)"
                    :class="deltaClass(row)"
                    class="shrink-0 text-sm font-medium tabular-nums"
                  >{{ deltaText(row) }}</span>
                  <span
                    v-if="!row.slot"
                    class="w-20 shrink-0 px-2.5 text-sm text-muted tabular-nums"
                  >0</span>
                  <UInput
                    v-else
                    :model-value="amountOf(row)"
                    type="number"
                    min="0"
                    step="1"
                    inputmode="numeric"
                    size="sm"
                    :color="row.uncertain ? 'warning' : undefined"
                    :highlight="row.uncertain"
                    :aria-label="t('portfolio.amountFor', { name: row.name ?? t('portfolio.stash.freeSlot') })"
                    class="w-20 shrink-0"
                    @update:model-value="edit(row, { amount: String($event) })"
                  />
                </li>
              </ul>
            </section>
          </template>
        </div>
      </template>
      <template #footer>
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-image"
          :label="t(status === 'ready' ? 'portfolio.stash.otherFile' : 'portfolio.stash.chooseFile')"
          @click="fileInput?.click()"
        />
        <UButton
          v-if="status === 'ready'"
          :disabled="loading || !selectedCount"
          :label="changeCount ? t('portfolio.stash.apply', { count: changeCount }, changeCount) : t('portfolio.stash.applyUnchanged')"
          @click="accept"
        />
      </template>
    </UModal>
  </div>
</template>
