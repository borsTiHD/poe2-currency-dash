<script setup lang="ts">
import { useEditorLink } from '~/composables/useEditorLink'
import type { ItemEditorState } from '~/utils/itemEditor'
import { editorToHash } from '~/utils/itemEditorLink'
import { priceCheckSearch } from '~/utils/priceCheck'

/**
 * Button and side panel to adjust the search for an entry. For an item the changes only last while it is open,
 * a wish is a search itself and can keep them, and a new one is made from it.
 */
const props = defineProps<{
  /** `wishedItem` = a wish that is an item; kept changes turn it into a search. */
  kind: 'item' | 'wish' | 'wishedItem' | 'new'
  /** Name of the entry, or the place of a new wish. */
  name: string
  search: ItemEditorState
  league: string
  /** Of the button. */
  label: string
  icon: string
  /** Why a wish cannot be kept like this. */
  problemOf?: (state: ItemEditorState) => string | null
}>()
const emit = defineEmits<{
  save: [state: ItemEditorState]
  /** Closed with changes that could have been saved. */
  drop: [state: ItemEditorState]
}>()
const open = defineModel<boolean>('open', { required: true })

const { t } = useI18n()
const { editorLink } = useEditorLink()

const draft = ref<ItemEditorState | null>(null)
const state = computed<ItemEditorState | null>({
  get: () => draft.value ?? props.search,
  set: (next) => {
    draft.value = next
  }
})
const changed = computed(() => draft.value !== null && editorToHash(draft.value) !== editorToHash(props.search))
const adjusted = computed(() => priceCheckSearch(state.value))
const isSavable = computed(() => props.kind === 'new' || (props.kind !== 'item' && changed.value))
const problem = computed(() => isSavable.value && state.value ? props.problemOf?.(state.value) ?? null : null)

/** Thrown away when it is opened again, so the content does not jump back while the panel closes. */
watch(open, (isOpen) => {
  if (isOpen) draft.value = null
  else if (isSavable.value && changed.value && !problem.value && draft.value) emit('drop', draft.value)
})

function save() {
  const next = state.value
  if (!next || !isSavable.value || problem.value) return
  draft.value = null
  open.value = false
  emit('save', next)
}

async function openPriceCheck() {
  const hash = await editorLink(() => state.value)
  draft.value = null
  await navigateTo({ path: '/price-check', query: props.league ? { league: props.league } : {}, hash })
}
</script>

<template>
  <USlideover
    v-model:open="open"
    :title="t(kind === 'new' ? 'armoury.search.newTitle' : 'armoury.search.title', { name })"
    :description="t(`armoury.search.${kind}Help`)"
    :ui="{ content: 'max-w-none sm:max-w-2xl', header: 'shrink-0 py-3', body: 'p-0 sm:p-0', footer: 'block space-y-3 p-4 sm:px-5' }"
  >
    <UButton
      color="neutral"
      variant="outline"
      :icon="icon"
      class="w-full justify-center"
    >
      {{ label }}
    </UButton>

    <template #body>
      <ItemEditorForm
        v-model="state"
        locked
      />
      <p class="p-4 pt-0 text-xs leading-5 text-muted sm:px-5">
        {{ t('item.tradeLink.disclaimer') }}
      </p>
    </template>

    <template #footer>
      <p
        v-if="problem"
        role="status"
        class="flex gap-2 text-sm"
      >
        <UIcon
          name="i-lucide-triangle-alert"
          class="mt-0.5 size-4 shrink-0 text-warning"
        />
        {{ problem }}
      </p>
      <div class="grid gap-x-3 gap-y-2 sm:grid-cols-2 sm:items-start">
        <ItemTradeButton
          :league="league"
          :search="adjusted"
        />
        <ItemGameSearch
          v-if="state && adjusted"
          :state="state"
        />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <UButton
          v-if="kind !== 'item'"
          icon="i-lucide-save"
          :disabled="!isSavable || Boolean(problem)"
          @click="save"
        >
          {{ t('armoury.search.save') }}
        </UButton>
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-rotate-ccw"
          :disabled="!changed"
          @click="draft = null"
        >
          {{ t('armoury.search.reset') }}
        </UButton>
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-arrow-right"
          @click="openPriceCheck"
        >
          {{ t('armoury.search.priceCheck') }}
        </UButton>
      </div>
    </template>
  </USlideover>
</template>
