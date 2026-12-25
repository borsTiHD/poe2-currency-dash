<script setup lang="ts">
import { isPrivateHost } from '~~/shared/utils/privateHost'

const { t } = useI18n()
const isPublic = ref(false)

onMounted(() => {
  isPublic.value = !isPrivateHost(window.location.hostname)
})
</script>

<template>
  <UAlert
    :color="isPublic ? 'error' : 'warning'"
    variant="subtle"
    icon="i-lucide-shield-alert"
    :title="t(isPublic ? 'admin.passwordNotice.publicTitle' : 'admin.passwordNotice.title')"
    :description="t(isPublic ? 'admin.passwordNotice.publicDescription' : 'admin.passwordNotice.description')"
  />
</template>
