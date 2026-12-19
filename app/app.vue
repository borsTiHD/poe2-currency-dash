<script setup lang="ts">
import { EXCHANGE_PROVIDER_URLS, TRACKED_ITEMS_SOURCE_NAME, TRACKED_ITEMS_SOURCE_URL } from '~~/shared/types/constants'
import { useDemoBuild, useDemoFixtureInfo } from '~/composables/useDemoMode'

const { t, locale, setLocale } = useI18n()
const runtimeConfig = useRuntimeConfig()
const appVersion = runtimeConfig.public.appVersion
const demoBuild = useDemoBuild()
const repositoryUrl = runtimeConfig.public.repositoryUrl
const demoFixture = useDemoFixtureInfo()

useHead(() => ({
  meta: [
    { name: 'viewport', content: 'width=device-width, initial-scale=1' },
    { name: 'theme-color', content: '#1f1a14' }
  ],
  link: [
    { rel: 'icon', type: 'image/svg+xml', href: `${runtimeConfig.app.baseURL}favicon.svg` },
    { rel: 'icon', sizes: '32x32', href: `${runtimeConfig.app.baseURL}favicon.ico` },
    { rel: 'apple-touch-icon', href: `${runtimeConfig.app.baseURL}apple-touch-icon.png` },
    { rel: 'manifest', href: `${runtimeConfig.app.baseURL}manifest.webmanifest` }
  ],
  htmlAttrs: {
    lang: locale.value
  }
}))

const darkScope = 'dark'
const route = useRoute()
const bare = computed(() => route.path === '/mini')
const { serverInfoEnabled, exchangeProvider, tradeEnabled } = useAppFeatures()
const footerLinkClass = 'text-toned underline decoration-(--ui-border-accented) underline-offset-4 transition-colors hover:text-highlighted hover:decoration-primary'

const navItems = computed(() => [
  {
    to: '/',
    label: t('header.marketOverview'),
    icon: 'i-lucide-layout-grid',
    active: route.path === '/' || route.path.startsWith('/currency/')
  },
  {
    to: '/market',
    label: t('header.marketTable'),
    icon: 'i-lucide-table-2',
    active: route.path === '/market'
  },
  {
    to: '/market-map',
    label: t('header.marketMap'),
    icon: 'i-lucide-layout-panel-left',
    active: route.path === '/market-map'
  },
  {
    to: '/watchlist',
    label: t('header.watchlist'),
    icon: 'i-lucide-star',
    active: route.path === '/watchlist'
  },
  {
    to: '/portfolio',
    label: t('header.portfolio'),
    icon: 'i-lucide-wallet',
    active: route.path === '/portfolio'
  },
  {
    to: '/item-search',
    label: t('header.itemSearch'),
    icon: 'i-lucide-search',
    active: route.path === '/item-search'
  },
  ...(serverInfoEnabled.value
    ? [{
        to: '/server-info',
        label: t('header.serverInfo'),
        icon: 'i-lucide-server',
        active: route.path === '/server-info'
      }]
    : [])
])

const localeOptions = computed(() => [
  { label: t('languages.en'), value: 'en', icon: 'i-circle-flags-gb' },
  { label: t('languages.de'), value: 'de', icon: 'i-circle-flags-de' }
])
const selectedLocaleIcon = computed(() => localeOptions.value.find(option => option.value === locale.value)?.icon)
const selectedLocale = computed({
  get: () => locale.value,
  set: (value: string) => {
    void setLocale(value as 'en' | 'de')
  }
})

useSeoMeta({
  title: () => t('meta.title'),
  description: () => t('meta.description'),
  ogTitle: () => t('meta.title'),
  ogDescription: () => t('meta.description')
})
</script>

<template>
  <UApp>
    <div
      v-if="bare"
      class="min-h-screen text-default"
    >
      <NuxtPage />
    </div>
    <div
      v-else
      class="flex min-h-screen flex-col bg-default text-default"
    >
      <header
        :class="darkScope"
        class="sticky top-0 z-40 border-b border-default bg-(--cabinet-lacquer) text-default"
      >
        <UContainer class="flex h-13 items-center gap-4 sm:gap-8">
          <NuxtLink
            to="/"
            class="flex min-w-0 items-center gap-2.5 rounded-xs"
            :aria-label="t('header.title')"
          >
            <svg
              viewBox="0 0 24 24"
              class="size-6 shrink-0 text-primary"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              aria-hidden="true"
            >
              <rect
                x="2.75"
                y="5.75"
                width="18.5"
                height="12.5"
                rx="0.75"
              />
              <path d="M6.5 9.25h11" />
              <circle
                cx="12"
                cy="14"
                r="1.75"
              />
            </svg>
            <span class="hidden truncate font-condensed text-[15px] font-semibold tracking-[0.08em] text-highlighted uppercase sm:inline">
              {{ t('header.title') }}
            </span>
          </NuxtLink>

          <nav
            class="flex h-full items-stretch gap-1"
            :aria-label="t('header.mainNavigation')"
          >
            <NuxtLink
              v-for="item in navItems"
              :key="item.to"
              :to="item.to"
              :aria-label="item.label"
              :aria-current="item.active ? 'page' : undefined"
              class="relative inline-flex items-center gap-2 px-2.5 text-sm transition-colors"
              :class="item.active ? 'text-highlighted' : 'text-muted hover:text-highlighted'"
            >
              <UIcon
                :name="item.icon"
                class="size-4"
                :class="item.active ? 'text-primary' : ''"
              />
              <span class="hidden md:inline">{{ item.label }}</span>
              <span
                v-if="item.active"
                class="absolute inset-x-2.5 -bottom-px h-0.5 bg-primary"
                aria-hidden="true"
              />
            </NuxtLink>
          </nav>

          <div class="ml-auto flex items-center gap-2 sm:gap-3">
            <span class="hidden items-center gap-1.5 font-condensed text-xs tracking-wide text-muted uppercase lg:inline-flex">
              <span
                class="size-1.5 rounded-full"
                :class="demoBuild ? 'bg-warning' : 'bg-success'"
              />
              {{ demoBuild ? t('header.demoData') : t('header.serverCached') }}
            </span>
            <USelect
              v-model="selectedLocale"
              :items="localeOptions"
              :icon="selectedLocaleIcon"
              value-key="value"
              label-key="label"
              size="sm"
              variant="ghost"
              class="w-32"
              :aria-label="t('header.language')"
            />
            <ClientOnly>
              <BrowserAlertsMenu />
            </ClientOnly>
            <UColorModeButton />
            <UButton
              v-if="repositoryUrl"
              :to="repositoryUrl"
              target="_blank"
              rel="noopener"
              icon="i-simple-icons-github"
              color="neutral"
              variant="ghost"
              size="sm"
              :aria-label="t('header.repository')"
            />
          </div>
        </UContainer>
      </header>

      <div
        v-if="demoBuild"
        class="border-b border-default bg-elevated/60"
      >
        <UContainer class="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-xs text-muted">
          <UIcon
            name="i-lucide-flask-conical"
            class="size-4 shrink-0 text-warning"
          />
          <span>{{ t('demoBuild.banner', { date: demoFixture.date.value, league: demoFixture.league }) }}</span>
          <NuxtLink
            v-if="repositoryUrl"
            :to="repositoryUrl"
            target="_blank"
            :class="footerLinkClass"
          >{{ t('demoBuild.selfHost') }}</NuxtLink>
        </UContainer>
      </div>

      <UMain class="flex-1">
        <NuxtPage />
      </UMain>

      <footer class="border-t border-default">
        <UContainer class="flex flex-col gap-1 py-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            {{ t('footer.dataFrom') }}
            <NuxtLink
              :to="EXCHANGE_PROVIDER_URLS[exchangeProvider]"
              target="_blank"
              :class="footerLinkClass"
            >{{ exchangeProvider }}</NuxtLink>
            <template v-if="tradeEnabled">
              {{ ` ${t('footer.and')} ` }}
              <NuxtLink
                :to="TRACKED_ITEMS_SOURCE_URL"
                target="_blank"
                :class="footerLinkClass"
              >{{ TRACKED_ITEMS_SOURCE_NAME }}</NuxtLink>
            </template>
            · {{ t('footer.notAffiliated') }}
          </p>
          <p class="text-dimmed">
            {{ demoBuild ? t('footer.demoBuild') : t('footer.proxied') }} · <span class="font-mono">v{{ appVersion }}</span>
          </p>
        </UContainer>
      </footer>
      <BrowserAlertsWatcher />
    </div>
  </UApp>
</template>
