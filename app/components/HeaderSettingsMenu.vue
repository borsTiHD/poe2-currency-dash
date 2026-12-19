<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { NavStyle } from '~/utils/navigation'

const { t, locale, setLocale } = useI18n()
const colorMode = useColorMode()
const { navStyle } = useNavPreferences()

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
  ]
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
