<script setup lang="ts">
useHead({
  meta: [
    { name: 'viewport', content: 'width=device-width, initial-scale=1' }
  ],
  link: [
    { rel: 'icon', href: '/favicon.ico' }
  ],
  htmlAttrs: {
    lang: 'en'
  }
})

const title = 'PoE2 Currency Dashboard'
const description = 'Self-hosted Path of Exile 2 currency tracker powered by poe.ninja data.'

useSeoMeta({
  title,
  description,
  ogTitle: title,
  ogDescription: description
})
</script>

<template>
  <UApp>
    <div class="min-h-screen bg-default">
      <UHeader
        :toggle="false"
        :ui="{ root: 'border-b border-muted' }"
      >
        <template #left>
          <NuxtLink
            to="/"
            class="flex items-center gap-2.5 min-w-0"
          >
            <div class="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/20">
              <UIcon
                name="i-lucide-chart-candlestick"
                class="size-4"
              />
            </div>
            <div class="min-w-0">
              <p class="text-sm font-semibold text-highlighted leading-tight truncate">PoE2 Currency Dashboard</p>
              <p class="text-[11px] text-muted leading-tight hidden sm:block">poe.ninja prices · self-hosted</p>
            </div>
          </NuxtLink>
        </template>

        <template #right>
          <UBadge
            color="neutral"
            variant="subtle"
            size="sm"
            class="hidden md:inline-flex"
          >
            <span class="size-1.5 rounded-full bg-success mr-1.5" />
            server-cached
          </UBadge>
          <UColorModeButton />
        </template>
      </UHeader>

      <UMain>
        <NuxtPage />
      </UMain>

      <UFooter :ui="{ root: 'border-t border-muted', container: 'py-4 lg:py-4' }">
        <template #left>
          <p class="text-xs text-dimmed">
            Data from
            <NuxtLink
              to="https://poe.ninja"
              target="_blank"
              class="text-muted hover:text-highlighted underline underline-offset-2"
            >poe.ninja</NuxtLink>
            · not affiliated with Grinding Gear Games
          </p>
        </template>
        <template #right>
          <p class="text-xs text-dimmed">
            Rate limit: ~12 req / 5 min · proxied & cached server-side
          </p>
        </template>
      </UFooter>
    </div>
  </UApp>
</template>
