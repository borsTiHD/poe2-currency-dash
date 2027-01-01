<script setup lang="ts">
import { MAX_ITEM_TEXT_LENGTH } from '~/utils/itemText'

/** Text field for items, for devices without Ctrl+V. */
const props = defineProps<{
  /** Takes the text and returns why it did not work, if so. */
  take: (text: string) => string | null
}>()

const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const id = useId()
const text = ref('')
const problem = ref<string | null>(null)

watch(open, () => {
  text.value = ''
  problem.value = null
})

function read(value: string) {
  text.value = value
  problem.value = props.take(value)
  if (value.trim() && !problem.value) open.value = false
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('armoury.paste.title')"
    :description="t('armoury.paste.help')"
    :ui="{ header: 'shrink-0 py-3' }"
  >
    <UButton
      icon="i-lucide-clipboard-paste"
      :label="t('armoury.paste.button')"
      class="justify-center"
    />
    <template #body>
      <div class="space-y-3">
        <UTextarea
          :id="id"
          :model-value="text"
          :rows="8"
          :maxlength="MAX_ITEM_TEXT_LENGTH"
          :placeholder="t('armoury.paste.placeholder')"
          :spellcheck="false"
          autofocus
          :aria-label="t('armoury.paste.title')"
          :aria-describedby="problem ? `${id}-problem` : undefined"
          class="w-full font-mono text-xs"
          @update:model-value="read(String($event ?? ''))"
        />
        <UAlert
          v-if="problem"
          :id="`${id}-problem`"
          color="warning"
          variant="subtle"
          icon="i-lucide-triangle-alert"
          :description="problem"
        />
      </div>
    </template>
  </UModal>
</template>
