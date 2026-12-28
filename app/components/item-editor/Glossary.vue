<script setup lang="ts">
import type { ItemEditorRow } from '~/utils/itemEditor'
import type { ItemModKind } from '~/utils/itemText'
import { MOD_THEMES, type ModTheme } from '~/utils/modThemes'

const { t } = useI18n()
const { explain } = useEditorGlossary()
const open = ref(false)

const GROUPS: ItemEditorRow['group'][] = ['property', 'total', 'mod', 'item']
const KINDS: ItemModKind[] = ['explicit', 'implicit', 'enchant', 'rune', 'desecrated', 'fractured', 'crafted', 'skill', 'relic']
const THEMES = Object.keys(MOD_THEMES) as ModTheme[]

const sections = computed(() => [
  {
    id: 'groups',
    terms: GROUPS.map(id => explain(`groups.${id}`))
  },
  {
    id: 'kinds',
    terms: [...KINDS.map(id => explain(`kinds.${id}`)), explain('local'), explain('tier')]
  }
])
</script>

<template>
  <UTooltip :text="t('itemEditor.glossary.open')">
    <UButton
      color="neutral"
      variant="ghost"
      size="xs"
      icon="i-lucide-info"
      :aria-label="t('itemEditor.glossary.open')"
      @click="open = true"
    />
  </UTooltip>

  <UModal
    v-model:open="open"
    :title="t('itemEditor.glossary.title')"
    :description="t('itemEditor.glossary.description')"
    :ui="{ content: 'sm:max-w-2xl', header: 'shrink-0 py-3' }"
  >
    <template #body>
      <div class="space-y-6 text-sm">
        <section
          v-for="section in sections"
          :key="section.id"
        >
          <h3 class="mb-1.5 font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
            {{ t(`itemEditor.glossary.${section.id}Title`) }}
          </h3>
          <p class="mb-2 leading-6 text-muted">
            {{ t(`itemEditor.glossary.${section.id}Intro`) }}
          </p>
          <dl class="divide-y divide-default border-y border-default">
            <div
              v-for="term in section.terms"
              :key="term.id"
              class="gap-4 py-2.5 sm:grid sm:grid-cols-[11rem_1fr]"
            >
              <dt class="font-medium break-words text-highlighted first-letter:uppercase">
                {{ term.name }}
              </dt>
              <dd class="leading-6 text-default">
                {{ term.text }}
              </dd>
            </div>
          </dl>
        </section>
        <section>
          <h3 class="mb-1.5 font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
            {{ t('itemEditor.glossary.themesTitle') }}
          </h3>
          <p class="mb-2 leading-6 text-muted">
            {{ t('itemEditor.glossary.themesIntro') }}
          </p>
          <ul class="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <li
              v-for="theme in THEMES"
              :key="theme"
              class="flex items-center gap-2"
            >
              <ItemEditorThemeIcon :theme="theme" />
              {{ t(`itemEditor.themes.${theme}`) }}
            </li>
          </ul>
        </section>
      </div>
    </template>
  </UModal>
</template>
