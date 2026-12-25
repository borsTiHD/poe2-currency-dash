<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { NavStyle } from '~/utils/navigation'
import { ADMIN_NAV_LINK, DATA_INFO_NAV_LINK } from '~/utils/navigation'
import { isNavPathHideable } from '~/utils/layoutSections'

const { t, locale, setLocale } = useI18n()
const colorMode = useColorMode()
const { navStyle } = useNavPreferences()
const { showHints, hiddenNav, setNavHidden } = useLayoutPreferences()

const route = useRoute()
const toast = useToast()
const { loginMethod, signedIn, isAdmin, userName, signOut } = useAuthSession()

async function endSession() {
  try {
    await signOut()
  } catch {
    toast.add({ title: t('auth.signOutFailed'), color: 'error', icon: 'i-lucide-circle-alert' })
  }
}

const accountLabel = computed(() => {
  const role = isAdmin.value ? 'admin' : 'user'
  return userName.value ? t(`auth.signedInAs.${role}`, { name: userName.value }) : t(`auth.signedIn.${role}`)
})

const accountItems = computed<DropdownMenuItem[]>(() => signedIn.value
  ? [
      { type: 'label', label: accountLabel.value },
      ...(isAdmin.value ? [{ label: t(ADMIN_NAV_LINK.labelKey), icon: ADMIN_NAV_LINK.icon, to: ADMIN_NAV_LINK.to }] : []),
      { label: t('auth.signOut'), icon: 'i-lucide-log-out', onSelect: () => void endSession() }
    ]
  : [{ label: t('auth.signIn'), icon: 'i-lucide-log-in', to: { path: '/login', query: { returnTo: route.fullPath } } }])

const { availableLinks } = useNavLinks()
const hideableLinks = computed(() => availableLinks.value.filter(link => isNavPathHideable(link.to)))

type ColorPreference = 'system' | 'light' | 'dark'

const localeOptions = [
  { value: 'de', labelKey: 'languages.de', icon: 'i-circle-flags-de' },
  { value: 'en', labelKey: 'languages.en', icon: 'i-circle-flags-gb' }
] as const

const colorOptions: Array<{ value: ColorPreference, labelKey: string, icon: string }> = [
  { value: 'system', labelKey: 'header.appearanceSystem', icon: 'i-lucide-monitor' },
  { value: 'light', labelKey: 'header.appearanceLight', icon: 'i-lucide-sun' },
  { value: 'dark', labelKey: 'header.appearanceDark', icon: 'i-lucide-moon' }
]

const navOptions: Array<{ value: NavStyle, labelKey: string, icon: string }> = [
  { value: 'dropdown', labelKey: 'header.navStyleDropdown', icon: 'i-lucide-chevrons-up-down' },
  { value: 'tabs', labelKey: 'header.navStyleTabs', icon: 'i-lucide-panel-top' }
]

const items = computed<DropdownMenuItem[][]>(() => [
  [
    { type: 'label', label: t('header.language') },
    ...localeOptions.map(option => ({
      label: t(option.labelKey),
      icon: option.icon,
      type: 'checkbox' as const,
      checked: locale.value === option.value,
      onSelect: () => {
        void setLocale(option.value)
      }
    }))
  ],
  [
    { type: 'label', label: t('header.appearance') },
    ...colorOptions.map(option => ({
      label: t(option.labelKey),
      icon: option.icon,
      type: 'checkbox' as const,
      checked: colorMode.preference === option.value,
      onSelect: () => {
        colorMode.preference = option.value
      }
    }))
  ],
  [
    { type: 'label', label: t('header.marketNavigation') },
    ...navOptions.map(option => ({
      label: t(option.labelKey),
      icon: option.icon,
      type: 'checkbox' as const,
      checked: navStyle.value === option.value,
      onSelect: () => {
        navStyle.value = option.value
      }
    }))
  ],
  [
    { type: 'label', label: t('header.display') },
    {
      label: t('layout.showHints'),
      icon: 'i-lucide-message-square-text',
      type: 'checkbox' as const,
      checked: showHints.value,
      onSelect: (event: Event) => {
        event.preventDefault()
        showHints.value = !showHints.value
      }
    },
    {
      label: t('layout.menuItems'),
      icon: 'i-lucide-list-checks',
      children: [
        [
          { type: 'label', label: t('layout.menuItemsHint') },
          ...hideableLinks.value.map(link => ({
            label: t(link.labelKey),
            icon: link.icon,
            type: 'checkbox' as const,
            checked: !hiddenNav.value.includes(link.to),
            onSelect: (event: Event) => {
              event.preventDefault()
              setNavHidden(link.to, !hiddenNav.value.includes(link.to))
            }
          }))
        ]
      ]
    }
  ],
  [{ label: t(DATA_INFO_NAV_LINK.labelKey), icon: DATA_INFO_NAV_LINK.icon, to: DATA_INFO_NAV_LINK.to }],
  ...(loginMethod.value ? [accountItems.value] : [])
])
</script>

<template>
  <UDropdownMenu
    :items="items"
    :content="{ align: 'end' }"
    :ui="{ content: 'w-60' }"
  >
    <UButton
      icon="i-lucide-settings-2"
      color="neutral"
      variant="ghost"
      size="sm"
      :aria-label="t('header.settings')"
    />
  </UDropdownMenu>
</template>
