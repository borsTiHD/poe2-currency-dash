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
  <section class="border border-default bg-elevated">
    <header class="border-b border-default px-4 py-3 sm:px-5">
      <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
        {{ t('admin.sessions.title') }}
      </h2>
    </header>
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
    <AdminConfirmModal
      v-model:open="open"
      :title="t('admin.sessions.confirmTitle')"
      :description="t('admin.sessions.confirmDescription')"
      :confirm-label="t('admin.sessions.end')"
      :loading="ending"
      @confirm="endAll"
    />
  </section>
</template>
