<script setup lang="ts">
import { EXCHANGE_PROVIDER_URLS, GGG_EXCHANGE_SOURCE_NAME, GGG_EXCHANGE_SOURCE_URL, GOLD_FEE_SOURCE_NAME, GOLD_FEE_SOURCE_PAGE_URL, TRACKED_ITEMS_SOURCE_NAME, TRACKED_ITEMS_SOURCE_URL } from '~~/shared/types/constants'
import { useDemoBuild, useDemoFixtureInfo } from '~/composables/useDemoBuild'
import { DATA_INFO_NAV_LINK, activeMarketLink } from '~/utils/navigation'
import { HIDE_HINTS_CLASS } from '~/utils/layoutSections'
import ItemIcon from '~/components/ItemIcon.vue'

const { t, locale } = useI18n()
/** Avatars (selects, search) show item icons and need the same addresses as everything else. */
const avatarTheme = { avatar: { as: { img: markRaw(ItemIcon) } } }
const runtimeConfig = useRuntimeConfig()
const appVersion = runtimeConfig.public.appVersion
const demoBuild = useDemoBuild()
const repositoryUrl = runtimeConfig.public.repositoryUrl
const demoFixture = useDemoFixtureInfo()

const { showHints } = useLayoutPreferences()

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
    lang: locale.value,
    class: showHints.value ? '' : HIDE_HINTS_CLASS
  }
}))

const darkScope = 'dark'
/** Several messages lie on top of each other and open when the mouse is over them; touch screens cannot do that. */
const stacksMessages = ref(false)
onMounted(() => {
  stacksMessages.value = window.matchMedia('(hover: hover)').matches
})
const route = useRoute()
const bare = computed(() => route.path === '/mini')
const { exchangeProvider, tradeEnabled, gggExchangeEnabled } = useAppFeatures()
const { serverInfoVisible } = useAuthSession()
useSessionSync()
const footerSources = computed(() => [
  { name: exchangeProvider.value, url: EXCHANGE_PROVIDER_URLS[exchangeProvider.value] },
  ...(tradeEnabled.value ? [{ name: TRACKED_ITEMS_SOURCE_NAME, url: TRACKED_ITEMS_SOURCE_URL }] : []),
  ...(gggExchangeEnabled.value && !demoBuild ? [{ name: GGG_EXCHANGE_SOURCE_NAME, url: GGG_EXCHANGE_SOURCE_URL }] : []),
  { name: GOLD_FEE_SOURCE_NAME, url: GOLD_FEE_SOURCE_PAGE_URL }
])

function footerSeparator(index: number): string {
  if (index === 0) return ''
  return index === footerSources.value.length - 1 ? ` ${t('footer.and')} ` : ', '
}
const footerLinkClass = 'text-toned underline decoration-(--ui-border-accented) underline-offset-4 transition-colors hover:text-highlighted hover:decoration-primary'

const serverButtonLabel = computed(() =>
  t('header.serverStatusLink', { status: demoBuild ? t('header.demoData') : t('header.serverCached') }))

const { navStyle, rememberMarketView } = useNavPreferences()
const { marketLinks } = useNavLinks()
const showMarketTabs = computed(() => navStyle.value === 'tabs'
  && Boolean(activeMarketLink(route.path))
  && marketLinks.value.length > 1)

watch(() => route.path, (path) => {
  const view = activeMarketLink(path)
  if (view) rememberMarketView(view.to)
}, { immediate: true })

useSeoMeta({
  title: () => t('meta.title'),
  description: () => t('meta.description'),
  ogTitle: () => t('meta.title'),
  ogDescription: () => t('meta.description')
})
</script>

<template>
  <UTheme :props="avatarTheme">
    <UApp :toaster="{ expand: !stacksMessages }">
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
              <span class="hidden truncate font-condensed text-[15px] font-semibold tracking-[0.08em] text-highlighted uppercase sm:inline lg:hidden xl:inline">
                {{ t('header.title') }}
              </span>
            </NuxtLink>

            <HeaderNav class="hidden lg:flex" />

            <div class="ml-auto flex min-w-0 items-center justify-end gap-1 sm:gap-1.5 md:flex-1">
              <HeaderSearch />
              <ClientOnly>
                <BrowserAlertsMenu />
                <template #fallback>
                  <span
                    class="inline-block size-8"
                    aria-hidden="true"
                  />
                </template>
              </ClientOnly>
              <UTooltip
                v-if="serverInfoVisible"
                :text="serverButtonLabel"
              >
                <UButton
                  to="/server-info"
                  icon="i-lucide-server"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                  :aria-label="serverButtonLabel"
                  :aria-current="route.path === '/server-info' ? 'page' : undefined"
                  class="relative"
                  :class="route.path === '/server-info' ? 'text-highlighted' : ''"
                >
                  <span
                    class="absolute top-1 right-1 size-1.5 rounded-full"
                    :class="demoBuild ? 'bg-warning' : 'bg-success'"
                    aria-hidden="true"
                  />
                </UButton>
              </UTooltip>
              <span
                class="mx-1 h-5 w-px bg-(--ui-border-accented)"
                aria-hidden="true"
              />
              <HeaderSettingsMenu />
              <div class="flex items-center gap-1 sm:gap-1.5 lg:hidden">
                <span
                  class="mx-1 h-5 w-px bg-(--ui-border-accented)"
                  aria-hidden="true"
                />
                <HeaderMobileMenu />
              </div>
            </div>
          </UContainer>
          <MarketTabs v-if="showMarketTabs" />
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
              <template
                v-for="(source, index) in footerSources"
                :key="source.name"
              >
                {{ footerSeparator(index) }}<NuxtLink
                  :to="source.url"
                  target="_blank"
                  :class="footerLinkClass"
                >{{ source.name }}</NuxtLink>
              </template>
              ·
              <NuxtLink
                :to="DATA_INFO_NAV_LINK.to"
                :class="footerLinkClass"
              >{{ t(DATA_INFO_NAV_LINK.labelKey) }}</NuxtLink>
              · {{ t('footer.notAffiliated') }}
            </p>
            <p class="text-dimmed">
              {{ demoBuild ? t('footer.demoBuild') : t('footer.proxied') }} · <span class="font-mono">v{{ appVersion }}</span>
              <template v-if="repositoryUrl">
                ·
                <NuxtLink
                  :to="repositoryUrl"
                  target="_blank"
                  rel="noopener"
                  :class="footerLinkClass"
                  class="inline-flex items-center gap-1"
                >
                  <UIcon
                    name="i-simple-icons-github"
                    class="size-3.5"
                  />
                  GitHub
                </NuxtLink>
              </template>
            </p>
          </UContainer>
        </footer>
        <BrowserAlertsWatcher />
      </div>
    </UApp>
  </UTheme>
</template>
