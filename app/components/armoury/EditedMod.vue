<script setup lang="ts">
import type { ModTierTable } from '~~/shared/utils/modTiers'
import { editedText, editedTier, valueOfTier, type EditableMod, type EditablePart, type ItemEdit } from '~/utils/itemTextEdit'
import { modTheme } from '~/utils/modThemes'
import { modLadders } from '~/utils/modTiers'

/** A mod of the item with fields for its values. Everything under one header goes together. */
const props = defineProps<{
  mod: EditableMod
  edit: ItemEdit
  /** Class the tiers are read for, missing when it has none. */
  tierClass?: string
  tiers: ModTierTable | null
}>()
const emit = defineEmits<{ change: [key: string, value: number | undefined], remove: [], restore: [] }>()
const { t } = useI18n()

const isRemoved = computed(() => props.edit.removed.includes(props.mod.key))
const parts = computed(() => props.mod.parts.map((part) => {
  const ladders = part.match ? modLadders(part.match, props.tierClass, props.tiers) : []
  return { part, ladders, text: editedText(part, props.edit), tier: editedTier(part, props.edit, ladders) }
}))
const name = computed(() => parts.value.map(({ text }) => text).join(' · '))
const notes = computed(() => [
  ['explicit', 'skill'].includes(props.mod.kind) ? '' : t(`itemEditor.kinds.${props.mod.kind}`),
  props.mod.affix ? t(`itemEditor.tiers.${props.mod.affix}Name`) : ''
].filter(Boolean).join(', '))
const quality = computed(() => props.mod.parts.flatMap(({ numbers }) => numbers).find(({ increase }) => increase)?.increase)

const choose = (part: EditablePart, tier: Parameters<typeof valueOfTier>[1]) => emit('change', part.numbers[0]!.key, valueOfTier(part, tier))
</script>

<template>
  <li class="flex items-start gap-2 py-2">
    <div class="min-w-0 flex-1 space-y-2">
      <div
        v-for="({ part, ladders, text, tier }, i) in parts"
        :key="i"
        class="flex flex-wrap items-start gap-x-3 gap-y-1.5"
      >
        <div class="min-w-0 flex-1 basis-36">
          <div class="flex items-start gap-2">
            <ItemEditorThemeIcon :theme="modTheme(part.match?.statText ?? part.text, mod.kind)" />
            <p
              class="min-w-0 text-sm break-words whitespace-pre-line"
              :class="isRemoved ? 'text-muted line-through' : 'text-highlighted'"
            >
              {{ text }}
            </p>
          </div>
          <div
            v-if="!isRemoved"
            class="ml-7 flex flex-wrap items-center gap-x-2 text-xs text-muted"
          >
            <span v-if="i === 0 && notes">{{ notes }}</span>
            <span v-if="i === 0 && quality">{{ t('armoury.edit.quality', { quality }) }}</span>
            <ItemEditorTierSelect
              v-if="ladders.length && part.numbers.length === 1"
              :ladders="ladders"
              :is-chosen="(_, number) => number === tier"
              :name="text"
              class="-ml-2 max-w-full text-muted"
              @choose="choose(part, $event)"
            />
            <span v-else-if="tier">T{{ tier }}</span>
          </div>
        </div>
        <ArmouryNumberFields
          v-if="part.numbers.length && !isRemoved"
          :numbers="part.numbers"
          :values="edit.values"
          :name="text"
          @change="(key, value) => emit('change', key, value)"
        />
      </div>
    </div>
    <UButton
      color="neutral"
      variant="ghost"
      size="xs"
      :icon="isRemoved ? 'i-lucide-undo-2' : 'i-lucide-x'"
      :aria-label="t(isRemoved ? 'armoury.edit.restore' : 'itemEditor.remove', { name })"
      :title="t(isRemoved ? 'armoury.edit.restore' : 'itemEditor.remove', { name })"
      @click="isRemoved ? emit('restore') : emit('remove')"
    />
  </li>
</template>
