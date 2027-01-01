<script setup lang="ts">
const { t } = useI18n()
const toast = useToast()
const { endAllSessions, loginMethod } = useAuthSession()

const open = ref(false)
const ending = ref(false)

async function endAll() {
  ending.value = true
  try {
    await endAllSessions()
  } catch {
    ending.value = false
    open.value = false
    toast.add({ title: t('admin.sessions.failed'), color: 'error', icon: 'i-lucide-circle-alert' })
  }
}
</script>

<template>
  <LayoutPanel :title="t('admin.sessions.title')">
    <div class="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
      <p class="max-w-2xl text-sm leading-6 text-muted">
        {{ t(loginMethod === 'password' ? 'admin.sessions.descriptionPassword' : 'admin.sessions.description') }}
      </p>
      <UButton
        color="error"
        variant="outline"
        icon="i-lucide-log-out"
        @click="open = true"
      >
        {{ t('admin.sessions.end') }}
      </UButton>
    </div>
    <LayoutConfirmModal
      v-model:open="open"
      :title="t('admin.sessions.confirmTitle')"
      :description="t('admin.sessions.confirmDescription')"
      :confirm-label="t('admin.sessions.end')"
      :loading="ending"
      @confirm="endAll"
    />
  </LayoutPanel>
</template>
