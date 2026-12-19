<script setup lang="ts">
import { MARKET_NAV_LINKS, isNavLinkActive } from '~/utils/navigation'
import { visibleNavLinks } from '~/utils/layoutSections'

const { t } = useI18n()
const route = useRoute()

const { hiddenNav } = useLayoutPreferences()

const tabs = computed(() => visibleNavLinks(MARKET_NAV_LINKS, hiddenNav.value, link => isNavLinkActive(link, route.path)).map(link => ({
  ...link,
  label: t(link.shortLabelKey ?? link.labelKey),
  title: t(link.labelKey),
  active: isNavLinkActive(link, route.path)
})))
</script>

<template>
  <div class="border-t border-default">
    <UContainer>
      <nav
        class="-mx-2.5 flex h-10 items-stretch gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none]"
        :aria-label="t('header.marketViews')"
      >
        <NuxtLink
          v-for="tab in tabs"
          :key="tab.to"
          :to="tab.to"
          :title="tab.title"
          :aria-current="tab.active ? 'page' : undefined"
          class="relative inline-flex shrink-0 items-center gap-2 px-2.5 text-sm transition-colors"
          :class="tab.active ? 'text-highlighted' : 'text-muted hover:text-highlighted'"
        >
          <UIcon
            :name="tab.icon"
            class="size-4"
            :class="tab.active ? 'text-primary' : ''"
          />
          <span>{{ tab.label }}</span>
          <span
            v-if="tab.active"
            class="absolute inset-x-2.5 bottom-0 h-0.5 bg-primary"
            aria-hidden="true"
          />
        </NuxtLink>
      </nav>
    </UContainer>
  </div>
</template>
