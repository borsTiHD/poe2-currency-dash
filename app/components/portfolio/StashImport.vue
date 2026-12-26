<script setup lang="ts">
import type { PortfolioPosition } from '~/utils/portfolio'
import { useStashImport } from '~/composables/useStashImport'
import { searchItems } from '~/utils/itemSearch'
import type { StashImportRow } from '~/utils/stashImport'

const props = defineProps<{
  league: string
  positions: PortfolioPosition[]
}>()
const emit = defineEmits<{ apply: [positions: PortfolioPosition[], changes: number, skipped: string[]] }>()

const { t } = useI18n()
const open = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const itemSearch = ref('')

const {
  status,
  rows,
  cutOuts,
  loading,
  pricesError,
  picker,
  changeCount,
  read,
  reset,
  edit,
  amountOf,
  itemKeyOf,
  changeOf,
  isSelected,
  apply
} = useStashImport(toRef(props, 'league'), toRef(props, 'positions'))

const groups = computed(() => {
  const same = rows.value.filter(row => row.kind === 'same' && !row.uncertain)
  const changes = rows.value.filter(row => row.kind === 'added' || row.kind === 'changed' || (row.kind === 'same' && row.uncertain))
  return [
    { id: 'changes', rows: changes },
    { id: 'emptied', rows: rows.value.filter(row => row.kind === 'emptied') },
    { id: 'free', rows: rows.value.filter(row => row.kind === 'free') },
    { id: 'same', rows: same }
  ].filter(group => group.rows.length > 0)
})
const uncertainCount = computed(() => rows.value.filter(row => row.uncertain).length)
const { options: pickerOptions, loading: pickerLoading, used: pickerUsed } = picker
const itemOptions = computed(() => searchItems(pickerOptions.value, itemSearch.value))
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
  const count = changeCount.value
  const { positions, skipped } = apply()
  emit('apply', positions, count, skipped)
  open.value = false
}

function hint(row: StashImportRow): string | null {
  if (row.kind !== 'free' && !row.item) return t('portfolio.stash.noPrice')
  if (row.kind !== 'emptied' && row.count === null) return t('portfolio.stash.unreadable')
  return row.uncertain ? t('portfolio.stash.uncertain') : null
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
              v-if="uncertainCount"
              class="text-sm text-warning"
            >
              {{ t('portfolio.stash.uncertainCount', { count: uncertainCount }) }}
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
                v-if="group.id === 'emptied' || group.id === 'free'"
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
                      v-if="row.kind === 'free'"
                      v-model:search-term="itemSearch"
                      :model-value="itemKeyOf(row)"
                      :items="itemOptions"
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
                    v-if="row.previous !== null && row.kind !== 'same'"
                    class="shrink-0 text-sm text-dimmed tabular-nums"
                  >{{ row.previous }} →</span>
                  <span
                    v-if="row.kind === 'emptied'"
                    class="w-20 shrink-0 text-right text-sm text-muted tabular-nums"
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
          :disabled="loading || !changeCount"
          :label="t('portfolio.stash.apply', { count: changeCount })"
          @click="accept"
        />
      </template>
    </UModal>
  </div>
</template>
