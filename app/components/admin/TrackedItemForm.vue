<script setup lang="ts">
import type { AdminTrackedItemsResponse, TrackedItemErrors, TrackedItemField, TrackedItemProfile } from '~~/shared/types/poe'
import {
  MAX_TRACKED_ITEM_ID_LENGTH,
  MAX_TRACKED_ITEM_NUMBER,
  MAX_TRACKED_ITEM_TEXT_LENGTH,
  changesTrackedItemSearch,
  defaultTrackedItemRarity,
  suggestTrackedItemId,
  validateTrackedItem
} from '~~/shared/utils/trackedItems'
import { MAX_TRADE_STATS } from '~~/shared/utils/tradeQuery'
import type { AdminSaveResult } from '~/composables/useAdminChange'
import { useTradeStats } from '~/composables/useTradeStats'
import type { ItemEditorState } from '~/utils/itemEditor'
import { emptyTrackedItem, hasStatRows, suggestTrackedItemLabel, toTrackedItem, trackedItemToEditor, trackedItemToForm } from '~/utils/trackedItemForm'

const props = defineProps<{
  state: AdminTrackedItemsResponse
  mode: 'create' | 'edit'
  /** The item to edit, or the one to copy. */
  source?: TrackedItemProfile
  /** Search to start with, taken over from the price check. */
  draft?: ItemEditorState
  saving: boolean
  save: (item: TrackedItemProfile) => Promise<AdminSaveResult>
}>()

const emit = defineEmits<{ saved: [item: TrackedItemProfile], cancel: [] }>()
const { t } = useI18n()

const { load: loadStats } = useTradeStats()

const form = reactive(trackedItemToForm(props.source))
const editor = ref<ItemEditorState | null>(props.draft ?? null)
/** The stat list knows the kinds a modifier can be searched as. */
const loading = ref(Boolean(props.source))
onMounted(async () => {
  if (!props.source) return
  editor.value = trackedItemToEditor(props.source, (await loadStats())?.stats ?? null)
  loading.value = false
})
const blank = emptyTrackedItem()

const idTouched = ref(false)
const labelTouched = ref(Boolean(props.source))
const errors = ref<TrackedItemErrors>({})
const failure = ref('')

const checked = computed(() => validateTrackedItem(toTrackedItem(editor.value, form, props.source)))
const item = computed(() => checked.value.profile)
const takenIds = computed(() => [...props.state.items, ...props.state.fileOnly].flatMap(entry => entry.id ? [entry.id] : []))

watch(editor, (next, previous) => {
  if (!labelTouched.value) form.label = suggestTrackedItemLabel(next)
  // Only uniques have a fixed name, so entering one on a search by hand means a unique until something else is chosen.
  if (next && previous && !next.item && !previous.name.trim() && next.name.trim() && next.rarity === blank.rarity) {
    editor.value = { ...next, rarity: defaultTrackedItemRarity({ name: next.name }) }
  }
}, { immediate: true })

if (props.mode === 'create') {
  watch([item, idTouched], () => {
    if (idTouched.value) return
    form.id = suggestTrackedItemId(item.value, [...takenIds.value, ...props.state.idsWithHistory])
  }, { immediate: true })
}

const reusesHistory = computed(() => props.mode === 'create' && props.state.idsWithHistory.includes(item.value.id) && !takenIds.value.includes(item.value.id))
const mixesHistory = computed(() => props.mode === 'edit' && !loading.value && props.source !== undefined
  && props.state.idsWithHistory.includes(props.source.id)
  && changesTrackedItemSearch(props.source, item.value))

/** The editor has no place for errors of its own fields. */
const EDITOR_FIELDS = computed<Partial<Record<TrackedItemField, string>>>(() => ({
  baseType: t('tradeSearch.baseType'),
  name: t('tradeSearch.itemName'),
  term: t('tradeSearch.itemName'),
  category: t('itemEditor.itemClass'),
  rarity: t('tradeSearch.rarity'),
  corrupted: t('itemEditor.corruptedLabel'),
  minItemLevel: t('itemEditor.filters.ilvl'),
  maxItemLevel: t('itemEditor.filters.ilvl'),
  minQuality: t('itemEditor.filters.quality'),
  maxQuality: t('itemEditor.filters.quality'),
  equipment: t('itemEditor.groups.property'),
  stats: t('itemEditor.groups.mod'),
  minMatches: t('itemEditor.match')
}))
const editorErrors = computed(() => (Object.keys(EDITOR_FIELDS.value) as TrackedItemField[]).flatMap((field) => {
  const text = errorText(field)
  if (!text) return []
  return [field === 'baseType' && errors.value.baseType === 'required' ? text : `${EDITOR_FIELDS.value[field]}: ${text}`]
}))

function errorText(field: TrackedItemField): string | undefined {
  const code = errors.value[field]
  if (!code) return undefined
  if (field === 'baseType' && code === 'required') return t('admin.items.errors.baseTypeOrName')
  if (code === 'tooLong') return t('admin.items.errors.tooLong', { max: field === 'id' ? MAX_TRACKED_ITEM_ID_LENGTH : MAX_TRACKED_ITEM_TEXT_LENGTH })
  if (code === 'range') return t('admin.items.errors.range', { max: MAX_TRACKED_ITEM_NUMBER })
  if (field === 'stats' && code === 'limit') return t('itemEditor.limitReached', { count: MAX_TRADE_STATS })
  if (code === 'limit') return t('admin.items.errors.limit', { max: props.state.maxActive })
  return t(`admin.items.errors.${code}`)
}

function localErrors(): TrackedItemErrors {
  const found = { ...checked.value.errors }
  if (props.mode === 'create') {
    if (!found.id && takenIds.value.includes(item.value.id)) found.id = 'taken'
    return found
  }
  // Ids written by hand may not follow the rules for new ones.
  const { id: _ignored, ...others } = found
  return others
}

async function submit() {
  failure.value = ''
  errors.value = localErrors()
  if (Object.keys(errors.value).length) return
  const saved = item.value
  const result = await props.save(saved)
  if (result.ok) {
    emit('saved', saved)
    return
  }
  errors.value = result.errors
  if (result.failure !== 'validation') failure.value = t(`admin.failures.${result.failure}`)
}
</script>

<template>
  <form
    class="space-y-5"
    novalidate
    @submit.prevent="submit"
  >
    <UAlert
      v-if="failure"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="failure"
    />

    <p
      v-if="loading"
      class="py-8 text-center text-sm text-muted"
    >
      {{ t('common.loading') }}
    </p>
    <div
      v-else
      class="border border-default"
    >
      <ItemEditorForm
        v-model="editor"
        :blank="blank"
        paste-anywhere
      />
    </div>
    <UAlert
      v-if="editorErrors.length"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
    >
      <template #description>
        <p
          v-for="text in editorErrors"
          :key="text"
        >
          {{ text }}
        </p>
      </template>
    </UAlert>
    <p
      v-if="hasStatRows(editor)"
      class="flex gap-2 text-xs leading-5 text-muted"
    >
      <UIcon
        name="i-lucide-info"
        class="mt-0.5 size-3.5 shrink-0"
      />
      {{ t('admin.items.narrowHelp') }}
    </p>

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField
        :label="t('admin.items.label')"
        :help="t('admin.items.labelHelp')"
        :error="errorText('label')"
      >
        <UInput
          v-model="form.label"
          class="w-full"
          @update:model-value="labelTouched = true"
        />
      </UFormField>
      <UFormField
        :label="t('admin.items.id')"
        :help="t(mode === 'create' ? 'admin.items.idHelp' : 'admin.items.idFixed')"
        :error="errorText('id')"
      >
        <UInput
          v-model="form.id"
          :disabled="mode === 'edit'"
          class="w-full"
          :ui="{ base: 'font-mono' }"
          @update:model-value="idTouched = Boolean(form.id.trim())"
        />
      </UFormField>
    </div>

    <div class="space-y-4 border-t border-default pt-4">
      <USwitch
        v-model="form.instantBuyout"
        :label="t('admin.items.instantBuyout')"
        :description="t('admin.items.instantBuyoutHelp')"
        :ui="{ base: 'ring-1 ring-accented data-[state=unchecked]:bg-(--ui-border-accented)' }"
      />
      <USwitch
        v-if="!form.instantBuyout"
        v-model="form.onlineOnly"
        :label="t('admin.items.onlineOnly')"
        :description="t('admin.items.onlineOnlyHelp')"
        :ui="{ base: 'ring-1 ring-accented data-[state=unchecked]:bg-(--ui-border-accented)' }"
      />
      <UFormField :error="errorText('enabled')">
        <USwitch
          v-model="form.enabled"
          :label="t('admin.items.enabled')"
          :description="t('admin.items.enabledHelp')"
          :ui="{ base: 'ring-1 ring-accented data-[state=unchecked]:bg-(--ui-border-accented)' }"
        />
      </UFormField>
    </div>

    <UAlert
      v-if="mixesHistory"
      color="warning"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      :title="t('admin.items.mixesHistoryTitle')"
      :description="t('admin.items.mixesHistoryDescription')"
    />
    <UAlert
      v-if="reusesHistory"
      color="warning"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      :title="t('admin.items.reusesHistoryTitle')"
      :description="t('admin.items.reusesHistoryDescription')"
    />

    <div class="flex flex-wrap justify-end gap-2">
      <UButton
        color="neutral"
        variant="outline"
        :disabled="saving"
        @click="emit('cancel')"
      >
        {{ t('common.cancel') }}
      </UButton>
      <UButton
        type="submit"
        icon="i-lucide-check"
        :disabled="loading"
        :loading="saving"
      >
        {{ t(mode === 'create' ? 'admin.items.create' : 'admin.items.save') }}
      </UButton>
    </div>
  </form>
</template>
