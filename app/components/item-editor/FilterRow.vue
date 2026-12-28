<script setup lang="ts">
import { rowLimit, rowTerms, withRowLimit, withRowOrigin, type ItemEditorRow, type RowSide } from '~/utils/itemEditor'
import type { ItemModKind } from '~/utils/itemText'

const props = defineProps<{
  looseness: number
  /** Search the parts of a sum one by one, or the sum again. */
  action?: 'split' | 'merge' | null
}>()
const emit = defineEmits<{ remove: [], action: [action: 'split' | 'merge'] }>()
const row = defineModel<ItemEditorRow>({ required: true })
const { t, locale } = useI18n()

/** Kinds that need no note: ordinary mods, and the ones that are clear from the text or the item. */
const UNNAMED_KINDS = new Set<ItemModKind>(['explicit', 'skill', 'relic'])
const SIDES: RowSide[] = ['min', 'max']

const name = computed(() => row.value.label ? t(`itemEditor.filters.${row.value.label}`) : row.value.text ?? '')
const originOptions = computed(() => (Object.keys(row.value.origins ?? {}) as ItemModKind[])
  .map(kind => ({ label: t(`itemEditor.origins.${kind}`), value: kind })))
const hasChoice = computed(() => originOptions.value.length > 1)
const kindNote = computed(() => {
  const { kind, origin } = row.value
  return kind && !UNNAMED_KINDS.has(kind) && !(hasChoice.value && kind === origin) ? t(`itemEditor.kinds.${kind}`) : ''
})
const notes = computed(() => [
  row.value.sources.length > 1 ? row.value.sources.join(' · ') : '',
  row.value.contained ? t('itemEditor.contained') : ''
].filter(Boolean))
const terms = computed(() => rowTerms(row.value))
const digits = computed(() => Math.max(1, row.value.decimals))
const ownValue = computed(() => {
  const value = row.value.value?.toLocaleString(locale.value, { maximumFractionDigits: digits.value })
  return value === undefined ? '' : row.value.percent ? `${value} %` : value
})

function setLimit(side: RowSide, value: number | null | undefined) {
  row.value = withRowLimit(row.value, side, value ?? undefined, props.looseness)
}
</script>

<template>
  <li class="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
    <div class="min-w-0 flex-1 basis-64">
      <div class="flex items-start gap-1">
        <UCheckbox
          :model-value="row.selected"
          :ui="{ label: 'break-words whitespace-pre-line' }"
          @update:model-value="row = { ...row, selected: $event === true }"
        >
          <template #label>
            {{ name }}
            <span
              v-if="kindNote"
              class="text-xs text-dimmed"
            >({{ kindNote }})</span>
          </template>
          <template
            v-if="notes.length"
            #description
          >
            <span
              v-for="note in notes"
              :key="note"
              class="block text-xs"
            >{{ note }}</span>
          </template>
        </UCheckbox>
        <ItemEditorRowInfo
          v-if="terms.length"
          :terms="terms"
          :name="name"
        />
      </div>
      <USelect
        v-if="hasChoice"
        :model-value="row.origin"
        :items="originOptions"
        value-key="value"
        label-key="label"
        size="xs"
        variant="ghost"
        :disabled="!row.selected"
        :aria-label="t('itemEditor.originFor', { name })"
        class="ml-4 max-w-full text-muted"
        @update:model-value="row = withRowOrigin(row, $event as ItemModKind)"
      />
      <UButton
        v-if="action"
        color="primary"
        variant="link"
        size="xs"
        :icon="action === 'split' ? 'i-lucide-split' : 'i-lucide-merge'"
        class="ml-6 px-0"
        @click="emit('action', action)"
      >
        {{ t(`itemEditor.${action}`) }}
      </UButton>
    </div>
    <div class="ml-auto flex shrink-0 items-center gap-2">
      <span
        v-if="ownValue"
        class="text-xs text-dimmed tabular-nums"
      >{{ t('itemEditor.own', { value: ownValue }) }}</span>
      <template v-if="row.hasValue">
        <UInputNumber
          v-for="side in SIDES"
          :key="side"
          :model-value="rowLimit(row, side, looseness) ?? null"
          :step-snapping="false"
          :format-options="{ maximumFractionDigits: digits }"
          :increment="false"
          :decrement="false"
          :disabled="!row.selected"
          :placeholder="t(`itemEditor.${side}Short`)"
          :aria-label="t(`itemEditor.${side}For`, { name })"
          disable-wheel-change
          size="sm"
          class="w-20"
          @update:model-value="setLimit(side, $event)"
        />
      </template>
      <UButton
        color="neutral"
        variant="ghost"
        size="xs"
        icon="i-lucide-x"
        :aria-label="t('itemEditor.remove', { name })"
        @click="emit('remove')"
      />
    </div>
  </li>
</template>
