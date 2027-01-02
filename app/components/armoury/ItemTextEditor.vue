<script setup lang="ts">
import { useItemEditTexts } from '~/composables/useItemEditTexts'
import { useItemTextEdit } from '~/composables/useItemTextEdit'
import type { ItemSource } from '~/utils/gearStore'

/**
 * Small button and side panel to change the item itself: its values and its mods. The search for it has a panel of its own,
 * `ArmourySearchEditor`.
 */
const props = defineProps<{
  source: ItemSource
  name: string
}>()
const emit = defineEmits<{
  /** `before` = the text the changes were made to. */
  save: [text: string, before: string]
  /** Closed with changes that could have been saved. */
  drop: [text: string, before: string]
}>()
const open = defineModel<boolean>('open', { required: true })

const { t } = useI18n()
const { ownValueName, outdatedText } = useItemEditTexts()
const {
  before, item, edit, text, changed, problem, outdated, values, offered, tiers, tierClass, failed,
  start, retry, setValue, remove, restore, add, replaceAdded, removeAdded, discard
} = useItemTextEdit(() => props.source)

const isSavable = computed(() => changed.value && !problem.value)
/** The changes stay in the fields until it is opened again, so nothing jumps back while the panel closes. */
let isSaved = false
watch(open, (isOpen) => {
  if (isOpen) {
    isSaved = false
    start()
  } else if (!isSaved && changed.value && problem.value !== 'tooLong') emit('drop', text.value, before.value)
}, { immediate: true })

function save() {
  if (!isSavable.value) return
  isSaved = true
  open.value = false
  emit('save', text.value, before.value)
}
const CAPTION = 'font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase'
</script>

<template>
  <USlideover
    v-model:open="open"
    :title="t('armoury.edit.title', { name })"
    :description="t('armoury.edit.help')"
    :ui="{ content: 'max-w-none sm:max-w-2xl', header: 'shrink-0 py-3', footer: 'block space-y-3 p-4 sm:px-5' }"
  >
    <UTooltip :text="t('armoury.edit.open')">
      <UButton
        color="neutral"
        variant="outline"
        icon="i-lucide-pencil"
        :aria-label="t('armoury.edit.open')"
      />
    </UTooltip>

    <template #body>
      <div
        v-if="item"
        class="space-y-6"
      >
        <section
          v-if="values.length"
          class="space-y-1"
        >
          <h3 :class="CAPTION">
            {{ t('armoury.edit.values') }}
          </h3>
          <ul class="divide-y divide-default">
            <li
              v-for="value in values"
              :key="value.id"
              class="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2"
            >
              <p class="min-w-0 flex-1 basis-36 text-sm break-words text-highlighted">
                {{ ownValueName(value.id, value.text) }}
              </p>
              <ArmouryNumberFields
                :numbers="value.numbers"
                :values="edit.values"
                :name="ownValueName(value.id, value.text)"
                :empty="value.isMissing"
                @change="setValue"
              />
            </li>
          </ul>
        </section>
        <section class="space-y-1">
          <h3 :class="CAPTION">
            {{ t('itemEditor.groups.mod') }}
          </h3>
          <ul class="divide-y divide-default">
            <ArmouryEditedMod
              v-for="mod in item.mods"
              :key="mod.key"
              :mod="mod"
              :edit="edit"
              :tier-class="tierClass"
              :tiers="tiers"
              @change="setValue"
              @remove="remove(mod.key)"
              @restore="restore(mod.key)"
            />
            <ArmouryAddedMod
              v-for="mod in edit.added"
              :key="mod.key"
              :model-value="mod"
              @update:model-value="replaceAdded"
              @remove="removeAdded(mod.key)"
            />
          </ul>
          <ItemEditorModPicker
            :offered="offered"
            :title="t('armoury.edit.add')"
            :item-class="tierClass"
            :tiers="tiers"
            class="pt-2"
            @pick-stat="add"
          />
        </section>
      </div>
      <UAlert
        v-else-if="failed"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="t('itemEditor.statsFailed')"
        :actions="[{ label: t('itemEditor.retry'), color: 'neutral', variant: 'outline', onClick: retry }]"
      />
      <USkeleton
        v-else
        class="h-96 w-full"
      />
    </template>

    <template #footer>
      <div
        role="status"
        class="empty:hidden"
      >
        <ArmouryHints
          v-if="problem || outdated.length"
          :texts="[problem ? t(`armoury.edit.problems.${problem}`) : '', outdated.length ? outdatedText(outdated) : ''].filter(Boolean)"
        />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <UButton
          icon="i-lucide-save"
          :disabled="!isSavable"
          @click="save"
        >
          {{ t('armoury.edit.save') }}
        </UButton>
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-undo-2"
          :disabled="!changed && !edit.added.length"
          @click="discard"
        >
          {{ t('armoury.edit.discard') }}
        </UButton>
      </div>
    </template>
  </USlideover>
</template>
