<script setup lang="ts">
import { MAX_ITEM_VALUE, possibleValue, type EditableNumber } from '~/utils/itemTextEdit'

/** Numbers of an item, entered as the game shows them. */
const props = defineProps<{
  numbers: EditableNumber[]
  /** Changed ones by their key; an empty field is missing in both. */
  values: Record<string, number | undefined>
  /** What the numbers belong to. */
  name: string
  /** They start empty and can be empty again; otherwise an empty field goes back to the value of the item. */
  empty?: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{ change: [key: string, value: number | undefined] }>()
const { t, locale } = useI18n()

const numberText = (value: number) => value.toLocaleString(locale.value, { maximumFractionDigits: 4 })
const valueOf = ({ key, value }: EditableNumber) => props.values[key] ?? (props.empty ? undefined : value)
/** Quality rounds, so some values cannot be reached: then it says which one it is instead. */
const adjusted = ref<{ key: string, typed: number, value: number } | null>(null)

function enter(number: EditableNumber, typed: number | null | undefined) {
  adjusted.value = null
  if (typed === null || typed === undefined) return emit('change', number.key, undefined)
  const value = possibleValue(number, typed)
  if (value !== typed) adjusted.value = { key: number.key, typed, value }
  emit('change', number.key, value)
}
/** The field keeps what was typed when the value stays the same, so it is made anew then. */
const fieldKey = ({ key }: EditableNumber) => adjusted.value?.key === key ? `${key}:${adjusted.value.typed}` : key
</script>

<template>
  <div class="ml-auto space-y-1 text-right">
    <div class="flex items-center justify-end gap-2">
      <UInputNumber
        v-for="(number, at) in numbers"
        :key="fieldKey(number)"
        :model-value="valueOf(number) ?? null"
        :min="number.isSigned ? -MAX_ITEM_VALUE : 0"
        :max="MAX_ITEM_VALUE"
        :step-snapping="false"
        :format-options="{ maximumFractionDigits: number.decimals }"
        :increment="false"
        :decrement="false"
        :disabled="disabled"
        :aria-label="numbers.length > 1 ? t('armoury.edit.valueOf', { name, number: at + 1, count: numbers.length }) : t('armoury.edit.value', { name })"
        disable-wheel-change
        size="sm"
        class="w-20"
        @update:model-value="enter(number, $event)"
      />
    </div>
    <p
      v-if="adjusted"
      role="status"
      class="max-w-44 text-xs leading-4 text-muted"
    >
      {{ t(numbers.find(({ key }) => key === adjusted!.key)?.increase ? 'armoury.edit.adjusted' : 'armoury.edit.limited', { typed: numberText(adjusted.typed), value: numberText(adjusted.value) }) }}
    </p>
  </div>
</template>
