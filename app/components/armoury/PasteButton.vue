<script setup lang="ts">
import type { PasteProblem } from '~/composables/useArmouryPage'
import { MAX_ITEM_TEXT_LENGTH } from '~/utils/itemText'

/** Text field for items and links, for devices without Ctrl+V. */
const props = defineProps<{
  /** Takes the text and returns why it did not work, if so. */
  take: (text: string) => Promise<PasteProblem | null>
}>()

const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const id = useId()
const text = ref('')
const problem = ref<PasteProblem | null>(null)
const reading = ref(false)
let latest = 0

watch(open, () => {
  latest++
  text.value = ''
  problem.value = null
  reading.value = false
})

async function read(value: string) {
  const run = ++latest
  text.value = value
  problem.value = null
  reading.value = true
  const found = await props.take(value)
  if (run !== latest) return
  reading.value = false
  problem.value = found
  if (value.trim() && !found) open.value = false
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
      size="md"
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
          :description="problem.text"
          :actions="problem.retry ? [{ label: t('itemEditor.retry'), color: 'neutral', variant: 'outline', onClick: () => void read(text) }] : undefined"
        />
        <p
          v-else-if="reading && text.trim()"
          role="status"
          class="text-sm text-muted"
        >
          {{ t('common.loading') }}
        </p>
      </div>
    </template>
  </UModal>
</template>
