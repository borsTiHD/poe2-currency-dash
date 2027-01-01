<script setup lang="ts">
import { costCurrencies } from '~/utils/gearCosts'
import { cleanCost, type GearCost } from '~/utils/gearStore'

/** What an item has cost: amount and currency. */
const cost = defineModel<GearCost | undefined>({ required: true })

const { t } = useI18n()
const id = useId()
const DEFAULT_CURRENCY = 'exalted'

const amount = ref('')
const currency = ref(DEFAULT_CURRENCY)
watch(cost, (value) => {
  amount.value = value ? String(value.amount) : ''
  if (value) currency.value = value.currency
}, { immediate: true })

const options = computed(() => costCurrencies(currency.value).map(({ id: value, name, image }) => ({ label: name, value, avatar: image ? { src: image, alt: '' } : undefined })))
const invalid = computed(() => amount.value.trim() !== '' && !cleanCost({ amount: amount.value, currency: currency.value }))

function save() {
  if (invalid.value) return
  const next = cleanCost({ amount: amount.value, currency: currency.value })
  if (next?.amount === cost.value?.amount && next?.currency === cost.value?.currency) return
  cost.value = next
}

function chooseCurrency(value: string) {
  currency.value = value
  if (amount.value.trim()) save()
}
</script>

<template>
  <div class="space-y-1.5">
    <label
      :for="id"
      class="block text-sm font-medium text-highlighted"
    >{{ t('armoury.cost.label') }}</label>
    <UFieldGroup class="flex w-full">
      <UInput
        :id="id"
        v-model="amount"
        inputmode="decimal"
        autocomplete="off"
        maxlength="12"
        :placeholder="t('armoury.cost.placeholder')"
        :color="invalid ? 'error' : undefined"
        :highlight="invalid"
        :aria-invalid="invalid"
        class="w-24"
        @blur="save"
        @keydown.enter="save"
      />
      <USelect
        :model-value="currency"
        :items="options"
        value-key="value"
        label-key="label"
        :avatar="options.find(option => option.value === currency)?.avatar"
        :aria-label="t('armoury.cost.currency')"
        class="min-w-0 flex-1"
        @update:model-value="chooseCurrency($event)"
      />
    </UFieldGroup>
    <p
      v-if="invalid"
      class="text-xs text-error"
    >
      {{ t('armoury.cost.invalid') }}
    </p>
  </div>
</template>
