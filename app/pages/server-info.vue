<script setup lang="ts">
import type { AuthSessionResponse, AppConfigResponse, ServerInfoResponse } from '~~/shared/types/poe'
import { hasRole } from '~~/shared/utils/authRole'
import { formatSnapshotIntervalLabel } from '~~/shared/types/constants'
import type { ServerInfoTabItem } from '~/components/server-info/Tabs.vue'
import { adminLoginRoute, isLoginRequiredError } from '~/utils/adminAccess'
import {
  RUN_GRACE_MS,
  alertsHealth,
  databaseHealth,
  parseServerInfoTab,
  rateLimitHealth,
  schedulerHealth,
  schedulerRunHealth,
  visibleServerInfoTabs,
  type ServerHealth,
  type ServerInfoTab
} from '~/utils/serverInfoStatus'

definePageMeta({
  middleware: async (to, from) => {
    // Tab changes keep the path. Not on the server: there `from` is this page already on the first load.
    if (import.meta.client && to.path === from.path && from.matched.length) return
    const request = useRequestFetch()
    const config = await request<AppConfigResponse>('/api/config').catch(() => null)
    if (config && !config.serverInfoEnabled) {
      return abortNavigation(createError({ statusCode: 404, statusMessage: 'Page Not Found' }))
    }
    if (config?.serverInfoAccess !== 'admin') return
    const session = await request<AuthSessionResponse>('/api/auth/session').catch(() => null)
    if (!session?.method) {
      return abortNavigation(createError({ statusCode: 503, statusMessage: 'Login is not configured' }))
    }
    if (!hasRole(session.role, 'admin')) return navigateTo(adminLoginRoute(session, to.fullPath), { replace: true })
  }
})

const { t } = useI18n()
const demoBuild = useDemoBuild()
const route = useRoute()
const router = useRouter()
const { data: info, pending, error, refresh } = useFetch<ServerInfoResponse>('/api/server-info', {
  key: 'server-info'
})
const rateLimits = useServerRateLimits()
const loginRequired = computed(() => isLoginRequiredError(error.value) || isLoginRequiredError(rateLimits.error.value))
const { refreshSession } = useAuthSession()
watch(loginRequired, (required) => {
  if (required) void refreshSession()
})

const nowMs = ref<number | null>(null)
const clockOffsetMs = ref(0)
const autoRefreshedTargets = new Set<number>()
let ticker: ReturnType<typeof setInterval> | null = null

function syncClock() {
  if (info.value?.serverTime) clockOffsetMs.value = info.value.serverTime - Date.now()
}

function scheduledTargets(): number[] {
  if (!info.value) return []
  const retries = [...info.value.diagnostics.retryQueue.exchange, ...info.value.diagnostics.retryQueue.trade]
  return [info.value.nextRuns.exchange, info.value.nextRuns.trade, info.value.gggExchange?.nextRunAt ?? null, ...retries.map(item => item.nextRetryAt)]
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
}

function autoRefreshAfterRuns() {
  if (nowMs.value === null || pending.value) return
  const now = nowMs.value
  const due = scheduledTargets().filter(target => now >= target + RUN_GRACE_MS && !autoRefreshedTargets.has(target))
  if (!due.length) return
  for (const target of due) autoRefreshedTargets.add(target)
  void refresh()
}

const GGG_PROGRESS_REFRESH_MS = 10_000
let lastGggRefreshAt = Date.now()

/** Keeps the GGG exchange progress live while a run or a backfill is going on. */
function refreshGggProgress() {
  const ggg = info.value?.gggExchange
  if (!ggg || pending.value || document.visibilityState !== 'visible') return
  const active = ggg.running !== null || ggg.leagues.some(league => league.state === 'loading')
  if (!active || Date.now() - lastGggRefreshAt < GGG_PROGRESS_REFRESH_MS) return
  lastGggRefreshAt = Date.now()
  void refresh()
}

function tick() {
  nowMs.value = Date.now() + clockOffsetMs.value
  if (loginRequired.value) return
  autoRefreshAfterRuns()
  refreshGggProgress()
}

watch(() => info.value?.serverTime, syncClock)

onMounted(() => {
  syncClock()
  tick()
  ticker = setInterval(tick, 1000)
})

onBeforeUnmount(() => {
  if (ticker) clearInterval(ticker)
  ticker = null
})

const snapshotInterval = computed(() =>
  formatSnapshotIntervalLabel(info.value?.snapshots.intervalMinutes ?? 60)
)
const databaseLabel = computed(() => {
  const dialect = info.value?.database
  if (dialect === 'postgres') return t('serverInfo.databasePostgres')
  if (dialect === 'sqlite') return t('serverInfo.databaseSqlite')
  return t('serverInfo.databaseUnknown')
})

const TAB_ICONS: Record<ServerInfoTab, string> = {
  'overview': 'i-lucide-layout-dashboard',
  'scheduler': 'i-lucide-calendar-clock',
  'rate-limits': 'i-lucide-gauge',
  'data': 'i-lucide-database',
  'tracked': 'i-lucide-crosshair',
  'alerts': 'i-lucide-bell-ring'
}

function tabHealth(tab: ServerInfoTab): ServerHealth {
  const current = info.value
  if (!current) return 'idle'
  if (tab === 'scheduler') return schedulerHealth(current)
  if (tab === 'rate-limits') return rateLimitHealth(rateLimits.data.value, rateLimits.serverNow.value)
  if (tab === 'data') return databaseHealth(current.database, current.databaseSize)
  if (tab === 'tracked') return schedulerRunHealth(current.diagnostics.trade, current.diagnostics.retryQueue.trade.length)
  if (tab === 'alerts') return alertsHealth(current.alerts)
  return 'idle'
}

const tabs = computed<ServerInfoTabItem[]>(() => visibleServerInfoTabs(info.value).map(id => ({
  id,
  label: t(`serverInfo.tabs.${id}`),
  icon: TAB_ICONS[id],
  health: tabHealth(id)
})))

const selectedTab = ref<ServerInfoTab>(parseServerInfoTab(route.query.tab))
watch(() => route.query.tab, (tab) => {
  selectedTab.value = parseServerInfoTab(tab)
})

/** Switches immediately and updates `?tab=` afterwards, so the tab never waits for the router. */
const activeTab = computed<ServerInfoTab>({
  get() {
    const requested = selectedTab.value
    return !info.value || tabs.value.some(tab => tab.id === requested) ? requested : 'overview'
  },
  set(tab) {
    if (tab === selectedTab.value) return
    selectedTab.value = tab
    void router.push({ query: { ...route.query, tab: tab === 'overview' ? undefined : tab } })
  }
})

const darkScope = 'dark'

useSeoMeta({
  title: () => t('serverInfo.title'),
  description: () => t('serverInfo.subtitle')
})
</script>

<template>
  <div>
    <section
      :class="darkScope"
      class="border-b border-(--cabinet-rule) bg-(--cabinet-lining) text-default"
    >
      <UContainer class="flex flex-col gap-4 pt-6 pb-3 lg:flex-row lg:items-end lg:justify-between">
        <div class="max-w-2xl space-y-1.5">
          <h1 class="font-condensed text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">
            {{ t('serverInfo.title') }}
          </h1>
          <p class="layout-hint text-sm leading-6 text-muted">
            {{ t('serverInfo.subtitle') }}
          </p>
        </div>
        <div
          v-if="info && !loginRequired"
          class="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted"
        >
          <span class="font-mono text-primary">v{{ info.version }}</span>
          <span>{{ info.provider }}</span>
          <span>{{ databaseLabel }}</span>
          <span>{{ snapshotInterval }}</span>
        </div>
      </UContainer>
      <UContainer v-if="info && !loginRequired">
        <ServerInfoTabs
          v-model="activeTab"
          :tabs="tabs"
        />
      </UContainer>
    </section>

    <UContainer class="space-y-6 py-6 lg:space-y-8 lg:py-8">
      <UAlert
        v-if="demoBuild"
        color="warning"
        variant="subtle"
        icon="i-lucide-flask-conical"
        :title="t('demoBuild.serverInfoTitle')"
        :description="t('demoBuild.serverInfoDescription')"
      />

      <UAlert
        v-if="loginRequired"
        color="warning"
        variant="subtle"
        icon="i-lucide-lock"
        :title="t('auth.sessionEndedTitle')"
        :description="t('auth.sessionEndedDescription')"
        :actions="[{ label: t('auth.signIn'), icon: 'i-lucide-log-in', to: { path: '/login', query: { returnTo: route.fullPath } } }]"
      />

      <UAlert
        v-else-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="t('serverInfo.loadErrorTitle')"
        :description="t('serverInfo.loadErrorDescription')"
      />

      <div
        v-else-if="pending && !info"
        class="flex items-center justify-center gap-2 border border-default bg-elevated/60 py-14 text-sm text-muted"
      >
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin text-primary"
        />
        {{ t('serverInfo.loading') }}
      </div>

      <div
        v-else-if="info"
        :id="`server-info-panel-${activeTab}`"
        role="tabpanel"
        :aria-labelledby="`server-info-tab-${activeTab}`"
      >
        <ServerInfoOverview
          v-if="activeTab === 'overview'"
          :info="info"
          :rate-limits="rateLimits"
          :now-ms="nowMs"
          @select="activeTab = $event"
        />
        <ServerInfoScheduler
          v-else-if="activeTab === 'scheduler'"
          :info="info"
          :now-ms="nowMs"
        />
        <DashboardServerRateLimits
          v-else-if="activeTab === 'rate-limits'"
          :state="rateLimits"
        />
        <div
          v-else-if="activeTab === 'data'"
          class="space-y-4"
        >
          <ServerInfoData :info="info" />
          <ServerInfoGggExchange
            v-if="info.gggExchange"
            :status="info.gggExchange"
          />
        </div>
        <ServerInfoTrackedItems
          v-else-if="activeTab === 'tracked'"
          :info="info"
        />
        <DashboardServerAlerts
          v-else-if="activeTab === 'alerts'"
          :alerts="info.alerts"
        />
      </div>
    </UContainer>
  </div>
</template>
