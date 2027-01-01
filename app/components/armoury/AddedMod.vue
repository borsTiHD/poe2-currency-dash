<script setup lang="ts">
import { addedNumbers, addedText, addedTier, laddersOf, type AddedMod } from '~/utils/itemTextEdit'
import { modTheme } from '~/utils/modThemes'

/** A mod the item did not have, with empty fields for its values at first. */
const mod = defineModel<AddedMod>({ required: true })
const emit = defineEmits<{ remove: [] }>()
const { t } = useI18n()

const text = computed(() => addedText(mod.value))
const numbers = computed(() => addedNumbers(mod.value))
const values = computed(() => Object.fromEntries(numbers.value.map(({ key }, at) => [key, mod.value.values[at]])))
const tier = computed(() => addedTier(mod.value))

/** Only asked when the lists do not say it. */
const UNKNOWN = 'unknown'
const isOpen = computed(() => new Set(mod.value.ladders.map(({ affix }) => affix)).size !== 1)
const affixes = computed(() => [
  { value: UNKNOWN, label: t('armoury.edit.affixUnknown') },
  ...(['prefix', 'suffix'] as const).map(affix => ({ value: affix, label: t(`itemEditor.tiers.${affix}Name`) }))
])

function setAffix(value: string) {
  mod.value = { ...mod.value, affix: value === 'prefix' || value === 'suffix' ? value : undefined }
}
function setValue(key: string, value: number | undefined) {
  const at = numbers.value.findIndex(number => number.key === key)
  mod.value = { ...mod.value, values: mod.value.values.map((old, i) => i === at ? value : old) }
}
</script>

<template>
  <li class="flex items-start gap-2 py-2">
    <div class="flex min-w-0 flex-1 flex-wrap items-start gap-x-3 gap-y-1.5">
      <div class="min-w-0 flex-1 basis-36">
        <div class="flex items-start gap-2">
          <ItemEditorThemeIcon :theme="modTheme(mod.statText)" />
          <p class="min-w-0 text-sm break-words whitespace-pre-line text-highlighted">
            {{ text }}
          </p>
        </div>
        <div class="ml-7 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <span>{{ t('armoury.edit.added') }}</span>
          <USelect
            v-if="isOpen"
            :model-value="mod.affix ?? UNKNOWN"
            :items="affixes"
            value-key="value"
            label-key="label"
            size="xs"
            variant="ghost"
            :aria-label="t('armoury.edit.affixOf', { name: text })"
            class="text-muted"
            @update:model-value="setAffix($event)"
          />
          <span v-else-if="mod.affix">{{ t(`itemEditor.tiers.${mod.affix}Name`) }}</span>
          <ItemEditorTierSelect
            v-if="laddersOf(mod).length && numbers.length === 1"
            :ladders="laddersOf(mod)"
            :is-chosen="(_, number) => number === tier"
            :name="text"
            class="max-w-full text-muted"
            @choose="setValue(numbers[0]!.key, $event[1])"
          />
          <span v-else-if="tier">T{{ tier }}</span>
        </div>
      </div>
      <ArmouryNumberFields
        v-if="numbers.length"
        :numbers="numbers"
        :values="values"
        :name="text"
        empty
        @change="setValue"
      />
    </div>
    <UButton
      color="neutral"
      variant="ghost"
      size="xs"
      icon="i-lucide-x"
      :aria-label="t('itemEditor.remove', { name: text })"
      :title="t('itemEditor.remove', { name: text })"
      @click="emit('remove')"
    />
  </li>
</template>
