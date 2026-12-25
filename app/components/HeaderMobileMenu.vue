<script setup lang="ts">
import { ADMIN_NAV_LINK, DATA_INFO_NAV_LINK, SERVER_INFO_NAV_LINK, isNavLinkActive, type NavLink } from '~/utils/navigation'

const { t } = useI18n()
const route = useRoute()
const { isAdmin, serverInfoVisible } = useAuthSession()
const open = ref(false)
const { marketLinks, primaryLinks } = useNavLinks()

watch(() => route.fullPath, () => {
  open.value = false
})

function entries(links: NavLink[]) {
  return links.map(link => ({
    ...link,
    label: t(link.labelKey),
    description: link.descriptionKey ? t(link.descriptionKey) : undefined,
    active: isNavLinkActive(link, route.path)
  }))
}

const serverLinks = computed(() => [
  ...(serverInfoVisible.value ? [SERVER_INFO_NAV_LINK] : []),
  ...(isAdmin.value ? [ADMIN_NAV_LINK] : [])
])

const groups = computed(() => [
  { key: 'market', title: t('header.market'), links: entries(marketLinks.value) },
  ...(primaryLinks.value.length ? [{ key: 'tools', title: t('header.tools'), links: entries(primaryLinks.value) }] : []),
  ...(serverLinks.value.length ? [{ key: 'server', title: t('header.server'), links: entries(serverLinks.value) }] : []),
  { key: 'help', title: t('header.help'), links: entries([DATA_INFO_NAV_LINK]) }
])
</script>

<template>
  <USlideover
    v-model:open="open"
    side="left"
    :title="t('header.title')"
    :ui="{ content: 'max-w-xs', body: 'p-0 sm:p-0' }"
  >
    <UButton
      icon="i-lucide-menu"
      color="neutral"
      variant="ghost"
      size="sm"
      :aria-label="t('header.openMenu')"
    />

    <template #body>
      <nav
        class="space-y-5 py-4"
        :aria-label="t('header.mainNavigation')"
      >
        <div
          v-for="group in groups"
          :key="group.key"
        >
          <p class="px-5 pb-1.5 font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase">
            {{ group.title }}
          </p>
          <ul>
            <li
              v-for="link in group.links"
              :key="link.to"
            >
              <NuxtLink
                :to="link.to"
                :aria-current="link.active ? 'page' : undefined"
                class="flex items-start gap-3 border-l-2 px-5 py-2 transition-colors"
                :class="link.active ? 'border-primary bg-elevated text-highlighted' : 'border-transparent text-toned hover:bg-elevated/60 hover:text-highlighted'"
              >
                <UIcon
                  :name="link.icon"
                  class="mt-0.5 size-4 shrink-0"
                  :class="link.active ? 'text-primary' : 'text-muted'"
                />
                <span class="min-w-0">
                  <span class="block text-sm">{{ link.label }}</span>
                  <span
                    v-if="link.description"
                    class="block text-xs leading-5 text-dimmed"
                  >{{ link.description }}</span>
                </span>
              </NuxtLink>
            </li>
          </ul>
        </div>
      </nav>
    </template>
  </USlideover>
</template>
