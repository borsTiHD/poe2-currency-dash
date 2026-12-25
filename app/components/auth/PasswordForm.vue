<script setup lang="ts">
import { allowsPasswordLogin } from '~~/shared/utils/privateHost'
import { readPasswordFailure, type PasswordFailure } from '~/utils/adminAccess'

const props = defineProps<{ returnTo: string }>()

const { t } = useI18n()
const { signInWithPassword } = useAuthSession()

const password = ref('')
const pending = ref(false)
const failure = ref<PasswordFailure | null>(null)
/** Locked until the address is known: the password must not leave the browser on an unsafe connection. */
const ready = ref(false)
const insecure = computed(() => failure.value === 'insecure')

onMounted(() => {
  if (allowsPasswordLogin(window.location)) ready.value = true
  else failure.value = 'insecure'
})

async function submit() {
  if (!ready.value || pending.value || !password.value) return
  pending.value = true
  failure.value = null
  try {
    await signInWithPassword(password.value, props.returnTo)
  } catch (err) {
    failure.value = readPasswordFailure(err)
    password.value = ''
    pending.value = false
  }
}
</script>

<template>
  <form
    class="space-y-4"
    method="post"
    @submit.prevent="submit"
  >
    <UAlert
      v-if="failure"
      :color="insecure || failure === 'origin' ? 'warning' : 'error'"
      variant="subtle"
      icon="i-lucide-circle-alert"
      role="alert"
      :title="t(`auth.password.failures.${failure}.title`)"
      :description="t(`auth.password.failures.${failure}.description`)"
    />
    <template v-if="!insecure">
      <input
        type="text"
        value="admin"
        autocomplete="username"
        class="hidden"
        tabindex="-1"
        aria-hidden="true"
        readonly
      >
      <UFormField :label="t('auth.password.label')">
        <UInput
          v-model="password"
          type="password"
          autocomplete="current-password"
          class="w-full"
          size="lg"
          :disabled="!ready"
        />
      </UFormField>
      <UButton
        type="submit"
        block
        icon="i-lucide-log-in"
        :loading="pending"
        :disabled="!ready || !password"
      >
        {{ t('auth.signIn') }}
      </UButton>
    </template>
  </form>
</template>
