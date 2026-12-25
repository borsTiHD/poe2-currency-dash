<script setup lang="ts">
import type { AdminAlertRule, AdminAlertRulesResponse, AlertRuleEntry, AlertRuleErrors, AlertRuleField } from '~~/shared/types/poe'
import { DEFAULT_TARGET_ID } from '~~/shared/types/constants'
import { isChangeAlertCondition, isGggAlertCondition } from '~~/shared/utils/alertConditions'
import {
  MAX_ALERT_COOLDOWN_MINUTES,
  MAX_ALERT_LABEL_LENGTH,
  MAX_ALERT_TEXT_LENGTH,
  MAX_ALERT_WINDOW_HOURS,
  changesAlertTrigger,
  suggestAlertRuleId,
  validateAlertRule
} from '~~/shared/utils/alertRules'
import { MAX_CONFIG_ID_LENGTH } from '~~/shared/utils/configEntryId'
import { TYPICAL_CURRENCY_ID_SET, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import type { AdminSaveResult } from '~/composables/useAdminChange'
import { useItemPicker, type ItemPickerOption } from '~/composables/useItemPicker'
import { useLeagues } from '~/composables/usePoeApi'
import { alertConditionsFor, alertRuleObstacle, alertRuleToForm, alertTargetIds, formToAlertRule } from '~/utils/alertRuleForm'
import { searchItems } from '~/utils/itemSearch'
import { portfolioKey } from '~/utils/portfolio'

const props = defineProps<{
  state: AdminAlertRulesResponse
  mode: 'create' | 'edit'
  /** The rule to edit, or the one to copy. */
  source?: AdminAlertRule
  saving: boolean
  save: (rule: AlertRuleEntry) => Promise<AdminSaveResult<AlertRuleErrors>>
}>()

const emit = defineEmits<{ saved: [name: string], cancel: [] }>()
const { t } = useI18n()
const { exact, sentence } = useAlertTexts()
const { gggExchangeEnabled } = useAppFeatures()
const { info: recording } = useRecording()

const form = reactive(alertRuleToForm(props.source, props.state.channels))
const item = ref<{ name: string, image?: string }>(props.source?.item ?? { name: '' })
const idTouched = ref(false)
const errors = ref<AlertRuleErrors>({})
const failure = ref('')

const rule = computed(() => formToAlertRule(form))
const takenIds = computed(() => [...props.state.rules, ...props.state.fileOnly].flatMap(entry => entry.id ? [entry.id] : []))

if (props.mode === 'create') {
  watch([rule, idTouched], () => {
    if (!idTouched.value) form.id = suggestAlertRuleId(rule.value, takenIds.value)
  }, { immediate: true })
}

/** USelect refuses empty values; no league has a name like this. */
const ALL_LEAGUES = '*'
const leaguesQuery = useLeagues()
const recordedLeagues = computed(() => recording.value.leagues ?? [])
const leagueChoice = computed({
  get: () => form.league || ALL_LEAGUES,
  set: (value: string) => {
    form.league = value === ALL_LEAGUES ? '' : value
  }
})
const leagueOptions = computed(() => {
  const names = new Set([...recordedLeagues.value, ...(form.league ? [form.league] : []), ...(leaguesQuery.data.value ?? []).map(league => league.name)])
  return [
    { value: ALL_LEAGUES, label: t('admin.alerts.allLeagues') },
    ...Array.from(names, name => ({ value: name, label: name, icon: recordedLeagues.value.includes(name) ? 'i-lucide-database' : undefined }))
  ]
})

const pickerLeague = computed(() => form.league || recordedLeagues.value[0] || leaguesQuery.data.value?.find(league => league.isCurrent)?.name || '')
const { options: pickerOptions, used: pickerUsed, loading: pickerLoading, error: pickerError } = useItemPicker(pickerLeague)
const itemSearch = ref('')
const itemKey = computed({
  get: () => form.itemId ? portfolioKey({ type: form.type, id: form.itemId }) : undefined,
  set: (key: string | undefined) => {
    const option = pickerOptions.value.find(entry => entry.value === key)
    if (option) pickItem(option)
  }
})
const itemOptions = computed(() => {
  const key = itemKey.value
  const known = pickerOptions.value
  const selected = key && !known.some(option => option.value === key)
    ? [{ value: key, label: item.value.name || form.itemId, description: t(`categories.${form.type}`) }]
    : []
  return searchItems([...selected, ...known], itemSearch.value)
})
const itemEmptyText = computed(() => {
  if (pickerLoading.value) return t('portfolio.itemsLoading')
  if (pickerError.value) return t('portfolio.itemsError')
  return itemSearch.value ? t('portfolio.itemsNoMatch', { term: itemSearch.value }) : t('portfolio.itemsEmpty')
})

function pickItem(option: ItemPickerOption) {
  form.type = option.itemType
  form.itemId = option.itemId
  item.value = { name: option.label, image: option.image }
  if (!alertConditionsFor(form.type).includes(form.condition)) form.condition = 'above'
  if (form.targetId === form.itemId) form.targetId = form.itemId === DEFAULT_TARGET_ID ? 'divine' : DEFAULT_TARGET_ID
}

function targetOf(id: string): { name: string, image?: string } {
  if (TYPICAL_CURRENCY_ID_SET.has(id)) return TYPICAL_CURRENCY_META[id as TypicalCurrencyId]
  return props.source?.targetId === id ? props.source.target : { name: id }
}

const targetName = computed(() => targetOf(form.targetId).name)
const targetOptions = computed(() => alertTargetIds(form.itemId, props.source?.targetId).map((id) => {
  const { name, image } = targetOf(id)
  return { value: id, label: name, avatar: image ? { src: image, alt: name } : undefined }
}))
const targetAvatar = computed(() => targetOptions.value.find(option => option.value === form.targetId)?.avatar)

const isGgg = computed(() => isGggAlertCondition(form.condition))
const isChange = computed(() => isChangeAlertCondition(form.condition))
const conditionOptions = computed(() => alertConditionsFor(form.type).map(value => ({ value, label: t(`admin.alerts.conditions.${value}`) })))
const directionOptions = computed(() => (['up', 'down'] as const).map(value => ({ value, label: t(`admin.alerts.directions.${value}`) })))
const valueUnit = computed(() => {
  if (form.condition === 'above' || form.condition === 'below') return targetName.value
  return form.condition === 'gggStockBelow' ? t('admin.alerts.unitItems') : '%'
})

const channelOptions = computed(() => {
  const missing = form.channels.concat(props.source?.channels ?? []).filter(id => !props.state.channels.some(channel => channel.id === id))
  return [
    ...props.state.channels.map(({ id, type, status }) => ({
      value: id,
      label: type ? `${id} (${t(`admin.alerts.channelTypes.${type}`)})` : id,
      description: status === 'active' ? undefined : t(`admin.alerts.channelStatus.${status}`)
    })),
    ...(props.mode === 'edit' ? Array.from(new Set(missing)) : []).map(id => ({ value: id, label: id, description: t('admin.alerts.channelStatus.missing') }))
  ]
})

const preview = computed(() => form.itemId && Number.isFinite(rule.value.value) ? sentence(rule.value, item.value.name, targetName.value) : '')
const obstacle = computed(() => form.itemId ? alertRuleObstacle(rule.value, { channels: props.state.channels, recording: recording.value, gggExchangeEnabled: gggExchangeEnabled.value }) : null)
const resetsState = computed(() => props.mode === 'create' || (props.source !== undefined && changesAlertTrigger(props.source, rule.value)))

function errorText(field: AlertRuleField): string | undefined {
  const code = errors.value[field]
  if (!code) return undefined
  const max = {
    tooLong: field === 'id' ? MAX_CONFIG_ID_LENGTH : field === 'label' ? MAX_ALERT_LABEL_LENGTH : MAX_ALERT_TEXT_LENGTH,
    range: exact(field === 'windowHours' ? MAX_ALERT_WINDOW_HOURS : MAX_ALERT_COOLDOWN_MINUTES),
    limit: props.state.maxRules
  }
  return t(`admin.alerts.errors.${code}`, code in max ? { max: max[code as keyof typeof max] } : {})
}

function localErrors(): AlertRuleErrors {
  const channelIds = [...props.state.channels.map(channel => channel.id), ...(props.mode === 'edit' ? props.source?.channels ?? [] : [])]
  const found = validateAlertRule(rule.value, channelIds).errors
  if (props.mode === 'create') {
    if (!found.id && takenIds.value.includes(rule.value.id)) found.id = 'taken'
    return found
  }
  // Ids written by hand may not follow the rules for new ones.
  const { id: _ignored, ...others } = found
  return others
}

// After a refused attempt the messages follow the input.
watch(rule, () => {
  if (Object.keys(errors.value).length) errors.value = localErrors()
})

async function submit() {
  failure.value = ''
  errors.value = localErrors()
  if (Object.keys(errors.value).length) return
  const name = rule.value.label ?? item.value.name
  const result = await props.save(rule.value)
  if (result.ok) {
    emit('saved', name)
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
        :label="t('admin.alerts.item')"
        :error="errorText('itemId') ?? errorText('type')"
      >
        <USelectMenu
          v-model="itemKey"
          v-model:search-term="itemSearch"
          :items="itemOptions"
          value-key="value"
          label-key="label"
          ignore-filter
          virtualize
          :loading="pickerLoading"
          :avatar="item.image ? { src: item.image, alt: item.name } : undefined"
          :placeholder="t('portfolio.itemPlaceholder')"
          :search-input="{ placeholder: t('portfolio.itemSearch') }"
          class="w-full"
          @update:open="pickerUsed = pickerUsed || $event"
        >
          <template #empty>
            {{ itemEmptyText }}
          </template>
        </USelectMenu>
      </UFormField>
      <UFormField
        :label="t('admin.alerts.league')"
        :error="errorText('league')"
      >
        <USelectMenu
          v-model="leagueChoice"
          :items="leagueOptions"
          value-key="value"
          label-key="label"
          :loading="leaguesQuery.isLoading.value"
          class="w-full"
        />
      </UFormField>
      <UFormField
        :label="t('admin.alerts.condition')"
        :error="errorText('condition')"
      >
        <USelect
          v-model="form.condition"
          :items="conditionOptions"
          class="w-full"
        />
      </UFormField>
      <UFormField
        :label="t('admin.alerts.target')"
        :help="isGgg ? t('admin.alerts.targetGggHelp') : undefined"
        :error="errorText('targetId')"
      >
        <USelect
          v-model="form.targetId"
          :items="targetOptions"
          :avatar="targetAvatar"
          class="w-full"
        />
      </UFormField>

      <div class="grid gap-4 min-[420px]:grid-cols-2 sm:col-span-2 sm:grid-cols-3">
        <UFormField
          v-if="isChange"
          :label="t('admin.alerts.direction')"
        >
          <USelect
            v-model="form.direction"
            :items="directionOptions"
            class="w-full"
          />
        </UFormField>
        <UFormField
          :label="t('admin.alerts.value', { unit: valueUnit })"
          :error="errorText('value')"
        >
          <UInput
            v-model.number="form.value"
            type="number"
            min="0"
            step="any"
            inputmode="decimal"
            class="w-full"
          />
        </UFormField>
        <UFormField
          v-if="form.condition === 'changePercent'"
          :label="t('admin.alerts.windowHours')"
          :error="errorText('windowHours')"
        >
          <UInput
            v-model.number="form.windowHours"
            type="number"
            min="0"
            step="any"
            inputmode="decimal"
            class="w-full"
          />
        </UFormField>
        <UFormField
          :label="t('admin.alerts.cooldown')"
          :error="errorText('cooldownMinutes')"
        >
          <UInput
            v-model.number="form.cooldownMinutes"
            type="number"
            min="0"
            step="any"
            inputmode="numeric"
            class="w-full"
          />
        </UFormField>
      </div>
    </div>

    <div
      class="space-y-1 border border-default bg-elevated px-3 py-2.5 text-sm"
      aria-live="polite"
    >
      <p class="text-xs text-muted">
        {{ t('admin.alerts.preview') }}
      </p>
      <p
        class="wrap-anywhere"
        :class="preview ? 'text-highlighted' : 'text-dimmed'"
      >
        {{ preview || t('admin.alerts.previewEmpty') }}
      </p>
      <p
        v-if="resetsState"
        class="text-xs leading-5 text-muted"
      >
        {{ t(mode === 'create' ? 'admin.alerts.firesAtOnce' : 'admin.alerts.firesAgain') }}
      </p>
    </div>

    <UFormField
      :label="t('admin.alerts.channels')"
      :error="errorText('channels')"
    >
      <UCheckboxGroup
        v-if="channelOptions.length"
        v-model="form.channels"
        :items="channelOptions"
      />
      <p
        v-else
        class="text-sm text-muted"
      >
        {{ t('admin.alerts.noChannels') }}
      </p>
    </UFormField>

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField
        :label="t('admin.alerts.label')"
        :help="t('admin.alerts.labelHelp')"
        :error="errorText('label')"
      >
        <UInput
          v-model="form.label"
          class="w-full"
        />
      </UFormField>
      <UFormField
        :label="t('admin.alerts.id')"
        :help="t(mode === 'create' ? 'admin.alerts.idHelp' : 'admin.alerts.idFixed')"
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

    <UFormField
      class="border-t border-default pt-4"
      :error="errorText('enabled')"
    >
      <USwitch
        v-model="form.enabled"
        :label="t('admin.alerts.enabled')"
        :description="t('admin.alerts.enabledHelp')"
        :ui="{ base: 'ring-1 ring-accented data-[state=unchecked]:bg-(--ui-border-accented)' }"
      />
    </UFormField>

    <UAlert
      v-if="obstacle"
      color="warning"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      :description="t(`admin.alerts.obstacles.${obstacle}`)"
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
        {{ t(mode === 'create' ? 'admin.alerts.create' : 'admin.alerts.save') }}
      </UButton>
    </div>
  </form>
</template>
