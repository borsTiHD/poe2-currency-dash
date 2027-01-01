<script setup lang="ts">
defineProps<{
  title: string
  description: string
  confirmLabel: string
  loading?: boolean
}>()

const emit = defineEmits<{ confirm: [] }>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
</script>

<template>
  <UModal
    v-model:open="open"
    :title="title"
    :description="description"
    :ui="{ header: 'shrink-0 py-3', footer: 'justify-end' }"
  >
    <template #footer>
      <UButton
        color="neutral"
        variant="outline"
        :disabled="loading"
        @click="open = false"
      >
        {{ t('common.cancel') }}
      </UButton>
      <UButton
        color="error"
        :loading="loading"
        @click="emit('confirm')"
      >
        {{ confirmLabel }}
      </UButton>
    </template>
  </UModal>
</template>
