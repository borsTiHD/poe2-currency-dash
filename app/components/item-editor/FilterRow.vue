<script setup lang="ts">
import type { ModLadder, ModTier } from '~~/shared/utils/modTiers'
import { rowLimit, rowTerms, withRowLimit, withRowOrigin, type ItemEditorRow, type RowSide } from '~/utils/itemEditor'
import type { ItemModKind } from '~/utils/itemText'
import { rowTheme } from '~/utils/modThemes'
import { isTierLimit, ownTier, tierRange, withTierLimit } from '~/utils/modTiers'

const props = defineProps<{
  looseness: number
  /** Search the parts of a sum one by one, or the sum again. */
  action?: 'split' | 'merge' | null
  /** Tiers of the mod on this item class, none when unknown. */
  ladders?: ModLadder[]
  /** The matching line of the item card is pointed at, or this row is. */
  marked?: boolean
}>()
const emit = defineEmits<{ remove: [], action: [action: 'split' | 'merge'], point: [pointed: boolean] }>()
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

const own = computed(() => ownTier(row.value, props.ladders ?? []))
interface TierOption { label: string, type?: 'label', value?: string, description?: string, number?: number, tier?: ModTier }
const tierOptions = computed<TierOption[][]>(() => (props.ladders ?? []).map(({ affix, tiers }, ladder) => [
  { type: 'label', label: t(`itemEditor.tiers.${affix}`) },
  ...tiers.map((tier, at) => ({
    value: `${ladder}.${at}`,
    label: t('itemEditor.tiers.option', { tier: at + 1, range: tierRange(tier, locale.value) }),
    description: [t('itemEditor.tiers.level', { level: tier[0] }), at + 1 === own.value ? t('itemEditor.tiers.own') : ''].filter(Boolean).join(' · '),
    number: at + 1,
    tier
  }))
]))
/** The tier the limit starts at, if it is one. */
const chosenTier = computed(() => tierOptions.value.flat().find(({ tier }) => tier && isTierLimit(row.value, tier, props.looseness)))

function chooseTier(value: string | undefined) {
  const tier = tierOptions.value.flat().find(option => option.value === value)?.tier
  if (tier) row.value = withTierLimit(row.value, tier, props.looseness)
}

function setLimit(side: RowSide, value: number | null | undefined) {
  row.value = withRowLimit(row.value, side, value ?? undefined, props.looseness)
}
</script>

<template>
  <li
    class="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-sm px-2 py-2 transition-colors"
    :class="{ 'bg-primary/15': marked }"
    @pointerenter="$event.pointerType === 'mouse' && emit('point', true)"
    @pointerleave="$event.pointerType === 'mouse' && emit('point', false)"
    @focusin="emit('point', true)"
    @focusout="emit('point', false)"
  >
    <div class="min-w-0 flex-1 basis-64">
      <div class="flex items-start gap-1">
        <ItemEditorThemeIcon
          :theme="rowTheme(row)"
          class="mr-1"
        />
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
        class="ml-11 max-w-[calc(100%-2.75rem)] text-muted"
        @update:model-value="row = withRowOrigin(row, $event as ItemModKind)"
      />
      <USelect
        v-if="tierOptions.length"
        :model-value="chosenTier?.value"
        :items="tierOptions"
        value-key="value"
        label-key="label"
        size="xs"
        variant="ghost"
        :aria-label="t('itemEditor.tiers.for', { name })"
        :ui="{ content: 'min-w-56' }"
        class="ml-11 max-w-[calc(100%-2.75rem)] text-muted"
        @update:model-value="chooseTier($event)"
      >
        {{ chosenTier ? t('itemEditor.tiers.chosen', { tier: chosenTier.number }) : t('itemEditor.tiers.choose') }}
      </USelect>
      <UButton
        v-if="action"
        color="primary"
        variant="link"
        size="xs"
        :icon="action === 'split' ? 'i-lucide-split' : 'i-lucide-merge'"
        class="ml-13 px-0"
        @click="emit('action', action)"
      >
        {{ t(`itemEditor.${action}`) }}
      </UButton>
    </div>
    <div class="ml-auto flex shrink-0 items-center gap-2">
      <span
        v-if="ownValue"
        class="text-xs text-dimmed tabular-nums"
      >{{ t('itemEditor.own', { value: own ? `${ownValue} (T${own})` : ownValue }) }}</span>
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
