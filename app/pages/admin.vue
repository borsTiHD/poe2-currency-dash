<script setup lang="ts">
import type { AuthSessionResponse } from '~~/shared/types/poe'
import { hasRole } from '~~/shared/utils/authRole'
import { ADMIN_TABS, adminLoginRoute, parseAdminTab, type AdminTab } from '~/utils/adminAccess'

definePageMeta({
  middleware: async (to, from) => {
    // Tab changes keep the path. Not on the server: there `from` is this page already on the first load.
    if (import.meta.client && to.path === from.path && from.matched.length) return
    const session = await useRequestFetch()<AuthSessionResponse>('/api/auth/session').catch(() => null)
    if (!session?.method) {
      return abortNavigation(createError({ statusCode: 404, statusMessage: 'Page Not Found' }))
    }
    if (!hasRole(session.role, 'admin')) return navigateTo(adminLoginRoute(session, to.fullPath), { replace: true })
  }
})

const { t } = useI18n()
const { loginMethod, refreshSession } = useAuthSession()
const route = useRoute()
const router = useRouter()
const trackedItems = useAdminTrackedItems()
const alertRules = useAdminAlertRules()
const loginRequired = computed(() => trackedItems.loginRequired.value || alertRules.loginRequired.value)
watch(loginRequired, (required) => {
  if (required) void refreshSession()
})

const TAB_ICONS: Record<AdminTab, string> = { items: 'i-lucide-crosshair', alerts: 'i-lucide-bell-ring' }
const tabs = computed(() => ADMIN_TABS.map(id => ({ id, label: t(`admin.tabs.${id}`), icon: TAB_ICONS[id] })))
const selectedTab = ref(parseAdminTab(route.query.tab))
watch(() => route.query.tab, (tab) => {
  selectedTab.value = parseAdminTab(tab)
})

/** Switches immediately and updates `?tab=` afterwards, so the tab never waits for the router. */
const activeTab = computed<AdminTab>({
  get: () => selectedTab.value,
  set(tab) {
    if (tab === selectedTab.value) return
    selectedTab.value = tab
    void router.push({ query: { ...route.query, tab: tab === ADMIN_TABS[0] ? undefined : tab } })
  }
})
const current = computed(() => activeTab.value === 'items' ? trackedItems : alertRules)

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
      <UContainer class="space-y-1.5 pt-6 pb-3">
        <h1 class="font-condensed text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">
          {{ t('admin.title') }}
        </h1>
        <p class="layout-hint text-sm leading-6 text-muted">
          {{ t('admin.subtitle') }}
        </p>
      </UContainer>
      <UContainer v-if="!loginRequired">
        <LayoutPageTabs
          v-model="activeTab"
          :tabs="tabs"
          :label="t('admin.tabs.label')"
          id-prefix="admin"
        />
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
        :actions="[{ label: t('auth.signIn'), icon: 'i-lucide-log-in', to: { path: '/login', query: { returnTo: route.fullPath } } }]"
      />
      <template v-else>
        <div
          :id="`admin-panel-${activeTab}`"
          role="tabpanel"
          :aria-labelledby="`admin-tab-${activeTab}`"
        >
          <UAlert
            v-if="current.error.value"
            color="error"
            variant="subtle"
            icon="i-lucide-circle-alert"
            :title="t('admin.loadError')"
          />
          <p
            v-else-if="current.pending.value && !current.data.value"
            class="py-14 text-center text-sm text-muted"
          >
            {{ t('common.loading') }}
          </p>
          <AdminTrackedItems
            v-else-if="activeTab === 'items'"
            :items="trackedItems"
          />
          <AdminAlertRules
            v-else
            :rules="alertRules"
          />
        </div>
        <AdminSessions />
      </template>
    </UContainer>
  </div>
</template>
