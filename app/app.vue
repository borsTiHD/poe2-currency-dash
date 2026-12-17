<script setup lang="ts">
const { t, locale, setLocale } = useI18n()
const appVersion = useRuntimeConfig().public.appVersion

useHead(() => ({
  meta: [
    { name: 'viewport', content: 'width=device-width, initial-scale=1' }
  ],
  link: [
    { rel: 'icon', href: '/favicon.ico' }
  ],
  htmlAttrs: {
    lang: locale.value
  }
}))

const route = useRoute()
const isMarket = computed(() => route.path === '/' || route.path.startsWith('/currency/'))
const isItemSearch = computed(() => route.path === '/item-search')
const isServerInfo = computed(() => route.path === '/server-info')
const { serverInfoEnabled } = useAppFeatures()

const localeOptions = computed(() => [
  { label: `\u{1F1EC}\u{1F1E7} ${t('languages.en')}`, value: 'en' },
  { label: `\u{1F1E9}\u{1F1EA} ${t('languages.de')}`, value: 'de' }
])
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
    <div class="min-h-screen bg-default text-default">
      <div class="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_70%_60%_at_50%_-10%,color-mix(in_oklab,var(--ui-color-primary-500)_16%,transparent),transparent_70%)] dark:bg-[radial-gradient(ellipse_70%_60%_at_50%_-10%,color-mix(in_oklab,var(--ui-color-primary-500)_12%,transparent),transparent_72%)]" />

      <UHeader
        :toggle="false"
        :ui="{
          root: 'relative border-b border-default/80 bg-default/85 backdrop-blur-md',
          container: 'max-w-[92rem]'
        }"
      >
        <template #left>
          <div class="flex items-center gap-3 sm:gap-5 min-w-0">
            <NuxtLink
              to="/"
              class="flex items-center gap-3 min-w-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
            >
              <div class="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/20 shadow-sm shrink-0">
                <UIcon
                  name="i-lucide-chart-candlestick"
                  class="size-4.5"
                />
              </div>
              <div class="min-w-0">
                <p class="text-sm font-semibold tracking-tight text-highlighted truncate">
                  {{ t('header.title') }}
                </p>
                <p class="text-[11px] text-muted truncate hidden sm:block">
                  {{ t('header.subtitle') }}
                </p>
              </div>
            </NuxtLink>

            <nav
              class="flex items-center gap-1 shrink-0"
              :aria-label="t('header.mainNavigation')"
            >
              <NuxtLink
                to="/"
                :aria-label="t('header.marketOverview')"
                class="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                :class="isMarket ? 'bg-muted/70 text-highlighted' : 'text-muted hover:text-highlighted hover:bg-muted/30'"
              >
                <UIcon
                  name="i-lucide-layout-dashboard"
                  class="size-3.5"
                />
                <span class="hidden lg:inline">{{ t('header.marketOverview') }}</span>
              </NuxtLink>
              <NuxtLink
                to="/item-search"
                :aria-label="t('header.itemSearch')"
                class="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                :class="isItemSearch ? 'bg-muted/70 text-highlighted' : 'text-muted hover:text-highlighted hover:bg-muted/30'"
              >
                <UIcon
                  name="i-lucide-search"
                  class="size-3.5"
                />
                <span class="hidden lg:inline">{{ t('header.itemSearch') }}</span>
              </NuxtLink>
              <NuxtLink
                v-if="serverInfoEnabled"
                to="/server-info"
                :aria-label="t('header.serverInfo')"
                class="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                :class="isServerInfo ? 'bg-muted/70 text-highlighted' : 'text-muted hover:text-highlighted hover:bg-muted/30'"
              >
                <UIcon
                  name="i-lucide-info"
                  class="size-3.5"
                />
                <span class="hidden lg:inline">{{ t('header.serverInfo') }}</span>
              </NuxtLink>
            </nav>
          </div>
        </template>

        <template #right>
          <div class="flex items-center gap-2 sm:gap-3">
            <USelect
              v-model="selectedLocale"
              :items="localeOptions"
              value-key="value"
              label-key="label"
              size="sm"
              class="w-32 sm:w-36"
              :aria-label="t('header.language')"
            />
            <UBadge
              color="neutral"
              variant="outline"
              size="sm"
              class="hidden md:inline-flex bg-elevated/60"
            >
              <span class="size-1.5 rounded-full bg-success mr-1.5" />
              {{ t('header.serverCached') }}
            </UBadge>
            <UColorModeButton />
          </div>
        </template>
      </UHeader>

      <UMain class="relative">
        <NuxtPage />
      </UMain>

      <UFooter
        :ui="{
          root: 'relative border-t border-default/80 bg-default/70',
          container: 'max-w-[92rem] py-5 lg:py-5'
        }"
      >
        <template #left>
          <p class="text-xs text-muted">
            {{ t('footer.dataFrom') }}
            <NuxtLink
              to="https://poe.ninja"
              target="_blank"
              class="text-toned hover:text-highlighted underline underline-offset-4 transition-colors"
            >poe.ninja</NuxtLink>.
            {{ t('footer.notAffiliated') }}
          </p>
        </template>
        <template #right>
          <p class="text-xs text-dimmed">
            {{ t('footer.proxied') }} · v{{ appVersion }}
          </p>
        </template>
      </UFooter>
    </div>
  </UApp>
</template>
