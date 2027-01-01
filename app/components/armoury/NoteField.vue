<script setup lang="ts">
import { cleanNote, MAX_GEAR_NOTE_LENGTH } from '~/utils/gearStore'

/** Free text, saved when the field is left and when the page is closed while typing. */
const note = defineModel<string | undefined>({ required: true })

const { t } = useI18n()
const id = useId()
const text = ref('')
watch(note, (value) => {
  text.value = value ?? ''
}, { immediate: true })

function save() {
  const next = cleanNote(text.value)
  if (next !== note.value) note.value = next
}
onMounted(() => window.addEventListener('pagehide', save))
onBeforeUnmount(() => window.removeEventListener('pagehide', save))
</script>

<template>
  <div class="space-y-1.5">
    <label
      :for="id"
      class="block text-sm font-medium text-highlighted"
    >{{ t('armoury.note.label') }}</label>
    <UTextarea
      :id="id"
      v-model="text"
      :rows="2"
      :maxrows="8"
      autoresize
      :maxlength="MAX_GEAR_NOTE_LENGTH"
      :placeholder="t('armoury.note.placeholder')"
      class="w-full"
      @blur="save"
    />
  </div>
</template>
