<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import { activeMarketLink, isNavLinkActive } from '~/utils/navigation'

const { t } = useI18n()
const route = useRoute()
const { navStyle } = useNavPreferences()
const { marketLinks, primaryLinks: toolLinks, marketLink } = useNavLinks()

const marketActive = computed(() => Boolean(activeMarketLink(route.path)))
const marketItems = computed<DropdownMenuItem[]>(() => marketLinks.value.map(link => ({
  label: t(link.labelKey),
  description: link.descriptionKey ? t(link.descriptionKey) : undefined,
  icon: link.icon,
  to: link.to,
  active: isNavLinkActive(link, route.path)
})))
const primaryLinks = computed(() => toolLinks.value.map(link => ({
  ...link,
  label: t(link.labelKey),
  active: isNavLinkActive(link, route.path)
})))

const linkClass = 'relative inline-flex items-center gap-2 px-2.5 text-sm transition-colors'
</script>

<template>
  <nav
    class="flex h-full items-stretch gap-1"
    :aria-label="t('header.mainNavigation')"
  >
    <UDropdownMenu
      v-if="navStyle === 'dropdown'"
      :items="marketItems"
      :content="{ align: 'start', sideOffset: 2 }"
      :ui="{ content: 'w-72', itemDescription: 'whitespace-normal' }"
    >
      <button
        type="button"
        :class="[linkClass, marketActive ? 'text-highlighted' : 'text-muted hover:text-highlighted']"
        :aria-current="marketActive ? 'page' : undefined"
      >
        <UIcon
          name="i-lucide-chart-candlestick"
          class="size-4"
          :class="marketActive ? 'text-primary' : ''"
        />
        <span>{{ t('header.market') }}</span>
        <UIcon
          name="i-lucide-chevron-down"
          class="size-3.5 text-dimmed"
        />
        <span
          v-if="marketActive"
          class="absolute inset-x-2.5 -bottom-px h-0.5 bg-primary"
          aria-hidden="true"
        />
      </button>
    </UDropdownMenu>
    <NuxtLink
      v-else
      :to="marketLink"
      :aria-current="marketActive ? 'page' : undefined"
      :class="[linkClass, marketActive ? 'text-highlighted' : 'text-muted hover:text-highlighted']"
    >
      <UIcon
        name="i-lucide-chart-candlestick"
        class="size-4"
        :class="marketActive ? 'text-primary' : ''"
      />
      <span>{{ t('header.market') }}</span>
      <span
        v-if="marketActive"
        class="absolute inset-x-2.5 -bottom-px h-0.5 bg-primary"
        aria-hidden="true"
      />
    </NuxtLink>

    <NuxtLink
      v-for="link in primaryLinks"
      :key="link.to"
      :to="link.to"
      :aria-current="link.active ? 'page' : undefined"
      :class="[linkClass, link.active ? 'text-highlighted' : 'text-muted hover:text-highlighted']"
    >
      <UIcon
        :name="link.icon"
        class="size-4"
        :class="link.active ? 'text-primary' : ''"
      />
      <span>{{ link.label }}</span>
      <span
        v-if="link.active"
        class="absolute inset-x-2.5 -bottom-px h-0.5 bg-primary"
        aria-hidden="true"
      />
    </NuxtLink>
  </nav>
</template>
