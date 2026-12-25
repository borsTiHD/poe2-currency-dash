<script setup lang="ts">
import type { AdminTrackedItemsResponse, TrackedItemErrors, TrackedItemField, TrackedItemProfile } from '~~/shared/types/poe'
import {
  MAX_TRACKED_ITEM_ID_LENGTH,
  MAX_TRACKED_ITEM_NUMBER,
  MAX_TRACKED_ITEM_TEXT_LENGTH,
  TRADE_ITEM_RARITIES,
  changesTrackedItemSearch,
  defaultTrackedItemRarity,
  suggestTrackedItemId,
  validateTrackedItem
} from '~~/shared/utils/trackedItems'
import type { AdminSaveResult } from '~/composables/useAdminTrackedItems'
import { formToTrackedItem, trackedItemToForm, type CorruptedChoice } from '~/utils/trackedItemForm'

const props = defineProps<{
  state: AdminTrackedItemsResponse
  mode: 'create' | 'edit'
  /** The item to edit, or the one to copy. */
  source?: TrackedItemProfile
  saving: boolean
  save: (item: TrackedItemProfile) => Promise<AdminSaveResult>
}>()

const emit = defineEmits<{ saved: [item: TrackedItemProfile], cancel: [] }>()
const { t } = useI18n()

const form = reactive(trackedItemToForm(props.source))
const idTouched = ref(false)
const rarityTouched = ref(Boolean(props.source))
const errors = ref<TrackedItemErrors>({})
const failure = ref('')

const item = computed(() => formToTrackedItem(form))
const takenIds = computed(() => [...props.state.items, ...props.state.fileOnly].flatMap(entry => entry.id ? [entry.id] : []))

watch(() => form.name, () => {
  if (!rarityTouched.value) form.rarity = defaultTrackedItemRarity(item.value.name)
})

if (props.mode === 'create') {
  watch([item, idTouched], () => {
    if (idTouched.value) return
    form.id = suggestTrackedItemId(item.value, [...takenIds.value, ...props.state.idsWithHistory])
  }, { immediate: true })
}

const reusesHistory = computed(() => props.mode === 'create' && props.state.idsWithHistory.includes(item.value.id) && !takenIds.value.includes(item.value.id))
const mixesHistory = computed(() => props.mode === 'edit' && props.source !== undefined
  && props.state.idsWithHistory.includes(props.source.id)
  && changesTrackedItemSearch(props.source, item.value))

const rarityOptions = computed(() => TRADE_ITEM_RARITIES.map(value => ({ value, label: t(`tradeSearch.rarities.${value}`) })))
const corruptedOptions = computed(() => (['any', 'no', 'yes'] as CorruptedChoice[]).map(value => ({ value, label: t(`admin.items.corruptedOptions.${value}`) })))

function errorText(field: TrackedItemField): string | undefined {
  const code = errors.value[field]
  if (!code) return undefined
  if (field === 'baseType' && code === 'required') return t('admin.items.errors.baseTypeOrName')
  if (code === 'tooLong') return t('admin.items.errors.tooLong', { max: field === 'id' ? MAX_TRACKED_ITEM_ID_LENGTH : MAX_TRACKED_ITEM_TEXT_LENGTH })
  if (code === 'range') return t('admin.items.errors.range', { max: MAX_TRACKED_ITEM_NUMBER })
  if (code === 'limit') return t('admin.items.errors.limit', { max: props.state.maxActive })
  return t(`admin.items.errors.${code}`)
}

function localErrors(): TrackedItemErrors {
  const found = validateTrackedItem(item.value).errors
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

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField
        :label="t('tradeSearch.baseType')"
        :error="errorText('baseType')"
      >
        <UInput
          v-model="form.baseType"
          :placeholder="t('tradeSearch.baseTypePlaceholder')"
          class="w-full"
        />
      </UFormField>
      <UFormField
        :label="t('admin.items.name')"
        :error="errorText('name')"
      >
        <UInput
          v-model="form.name"
          :placeholder="t('tradeSearch.itemNamePlaceholder')"
          class="w-full"
        />
      </UFormField>
      <p class="text-xs leading-5 text-muted sm:col-span-2">
        {{ t('admin.items.nameHelp') }}
      </p>

      <UFormField
        :label="t('tradeSearch.rarity')"
        :error="errorText('rarity')"
      >
        <USelect
          v-model="form.rarity"
          :items="rarityOptions"
          class="w-full"
          @update:model-value="rarityTouched = true"
        />
      </UFormField>
      <UFormField
        :label="t('admin.items.corrupted')"
        :error="errorText('corrupted')"
      >
        <USelect
          v-model="form.corrupted"
          :items="corruptedOptions"
          class="w-full"
        />
      </UFormField>
    </div>

    <div class="grid grid-cols-1 gap-4 min-[420px]:grid-cols-3">
      <UFormField
        v-for="field in (['minItemLevel', 'maxItemLevel', 'minQuality'] as const)"
        :key="field"
        :label="t(`admin.items.${field}`)"
        :error="errorText(field)"
      >
        <UInputNumber
          v-model="form[field]"
          :min="0"
          :max="MAX_TRACKED_ITEM_NUMBER"
          :increment="false"
          :decrement="false"
          :placeholder="t('admin.items.noLimit')"
          class="w-full"
        />
      </UFormField>
    </div>

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField
        :label="t('admin.items.label')"
        :help="t('admin.items.labelHelp')"
        :error="errorText('label')"
      >
        <UInput
          v-model="form.label"
          class="w-full"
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
        {{ t('admin.cancel') }}
      </UButton>
      <UButton
        type="submit"
        icon="i-lucide-check"
        :loading="saving"
      >
        {{ t(mode === 'create' ? 'admin.items.create' : 'admin.items.save') }}
      </UButton>
    </div>
  </form>
</template>
