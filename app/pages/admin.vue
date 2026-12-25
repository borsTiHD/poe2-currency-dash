<script setup lang="ts">
import type { AuthSessionResponse } from '~~/shared/types/poe'
import { hasRole } from '~~/shared/utils/authRole'
import { adminLoginRoute } from '~/utils/adminAccess'

definePageMeta({
  middleware: async (to) => {
    const session = await useRequestFetch()<AuthSessionResponse>('/api/auth/session').catch(() => null)
    if (!session?.method) {
      return abortNavigation(createError({ statusCode: 404, statusMessage: 'Page Not Found' }))
    }
    if (!hasRole(session.role, 'admin')) return navigateTo(adminLoginRoute(session, to.fullPath), { replace: true })
  }
})

const { t } = useI18n()
const { loginMethod } = useAuthSession()
const trackedItems = useAdminTrackedItems()
const { loginRequired, error, pending, data } = trackedItems

const darkScope = 'dark'

useSeoMeta({
  title: () => t('admin.title'),
  description: () => t('admin.subtitle'),
  robots: 'noindex'
})
</script>

<template>
  <div>
    <section
      :class="darkScope"
      class="border-b border-(--cabinet-rule) bg-(--cabinet-lining) text-default"
    >
      <UContainer class="space-y-1.5 py-6">
        <h1 class="font-condensed text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">
          {{ t('admin.title') }}
        </h1>
        <p class="layout-hint text-sm leading-6 text-muted">
          {{ t('admin.subtitle') }}
        </p>
      </UContainer>
    </section>

    <UContainer class="space-y-6 py-6 lg:space-y-8 lg:py-8">
      <AdminPasswordNotice v-if="loginMethod === 'password'" />
      <UAlert
        v-if="loginRequired"
        color="warning"
        variant="subtle"
        icon="i-lucide-lock"
        :title="t('auth.sessionEndedTitle')"
        :description="t('admin.sessionEnded')"
        :actions="[{ label: t('auth.signIn'), icon: 'i-lucide-log-in', to: { path: '/login', query: { returnTo: '/admin' } } }]"
      />
      <template v-else>
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="t('admin.loadError')"
        />
        <p
          v-else-if="pending && !data"
          class="py-14 text-center text-sm text-muted"
        >
          {{ t('common.loading') }}
        </p>
        <AdminTrackedItems
          v-else
          :items="trackedItems"
        />
        <AdminSessions />
      </template>
    </UContainer>
  </div>
</template>
