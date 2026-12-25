<script setup lang="ts">
import type { AuthSessionResponse } from '~~/shared/types/poe'
import { sanitizeReturnTo } from '~~/shared/utils/returnTo'
import { parseLoginFailure, skipsLoginPage } from '~/utils/adminAccess'

definePageMeta({
  middleware: async (to) => {
    const session = await useRequestFetch()<AuthSessionResponse>('/api/auth/session').catch(() => null)
    if (!session?.method) {
      return abortNavigation(createError({ statusCode: 404, statusMessage: 'Page Not Found' }))
    }
    if (skipsLoginPage(session, to.query.reason)) return navigateTo(sanitizeReturnTo(to.query.returnTo), { replace: true })
  }
})

const { t } = useI18n()
const route = useRoute()
const { signIn, loginMethod } = useAuthSession()

const failure = computed(() => parseLoginFailure(route.query.reason))
const returnTo = computed(() => sanitizeReturnTo(route.query.returnTo))
const leaving = ref(false)

async function start() {
  leaving.value = true
  await signIn(returnTo.value)
}

/** The browser may restore this page from its cache when the visitor goes back from the provider. */
function onPageShow() {
  leaving.value = false
}
onMounted(() => window.addEventListener('pageshow', onPageShow))
onBeforeUnmount(() => window.removeEventListener('pageshow', onPageShow))

useSeoMeta({
  title: () => t('auth.title'),
  description: () => t('auth.subtitle'),
  robots: 'noindex'
})
</script>

<template>
  <UContainer class="flex justify-center py-12 sm:py-20">
    <section class="w-full max-w-md space-y-5 border border-default bg-elevated p-5 sm:p-6">
      <div class="space-y-1.5">
        <h1 class="font-condensed text-2xl font-semibold tracking-tight text-highlighted">
          {{ t('auth.title') }}
        </h1>
        <p class="text-sm leading-6 text-muted">
          {{ t(loginMethod === 'password' ? 'auth.password.subtitle' : 'auth.subtitle') }}
        </p>
      </div>
      <AuthPasswordForm
        v-if="loginMethod === 'password'"
        :return-to="returnTo"
      />
      <template v-else>
        <UAlert
          v-if="failure"
          :color="failure === 'expired' || failure === 'denied' ? 'warning' : 'error'"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="t(`auth.reasons.${failure}.title`)"
          :description="t(`auth.reasons.${failure}.description`)"
        />
        <UButton
          block
          icon="i-lucide-log-in"
          :loading="leaving"
          @click="start"
        >
          {{ failure ? t('auth.retry') : t('auth.signIn') }}
        </UButton>
      </template>
    </section>
  </UContainer>
</template>
