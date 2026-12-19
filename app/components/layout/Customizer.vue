<script setup lang="ts">
import { LAYOUT_SECTIONS, type LayoutPage } from '~/utils/layoutSections'

const props = defineProps<{
  page: LayoutPage
}>()

const { t } = useI18n()
const { isHidden, setHidden, showAll, hiddenSections, showHints } = useLayoutPreferences()

const sections = computed(() => LAYOUT_SECTIONS[props.page])
const hidden = hiddenSections(props.page)
</script>

<template>
  <UPopover :content="{ align: 'end', side: 'bottom' }">
    <UButton
      icon="i-lucide-sliders-horizontal"
      color="neutral"
      variant="ghost"
      size="xs"
      class="-my-1 text-xs text-muted hover:text-highlighted"
      :label="hidden.length ? t('layout.customizeCount', { count: hidden.length }) : t('layout.customize')"
    />
    <template #content>
      <div class="w-80 max-w-[calc(100vw-2rem)]">
        <div class="border-b border-default px-4 py-3">
          <p class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('layout.title') }}
          </p>
          <p class="text-xs text-muted">
            {{ t('layout.description') }}
          </p>
        </div>
        <ul class="divide-y divide-default">
          <li
            v-for="section in sections"
            :key="section.id"
          >
            <label class="flex cursor-pointer items-start gap-3 px-4 py-2.5 hover:bg-elevated">
              <UIcon
                :name="section.icon"
                class="mt-0.5 size-4 shrink-0"
                :class="isHidden(page, section.id) ? 'text-dimmed' : 'text-primary'"
              />
              <span class="min-w-0 flex-1">
                <span
                  class="block text-sm font-medium"
                  :class="isHidden(page, section.id) ? 'text-muted' : 'text-highlighted'"
                >{{ t(section.labelKey) }}</span>
                <span class="block text-xs text-dimmed">{{ t(section.descriptionKey) }}</span>
              </span>
              <USwitch
                :model-value="!isHidden(page, section.id)"
                size="sm"
                class="mt-0.5"
                :aria-label="t(section.labelKey)"
                @update:model-value="value => setHidden(page, section.id, !value)"
              />
            </label>
          </li>
        </ul>
        <label class="flex cursor-pointer items-start gap-3 border-t border-default px-4 py-2.5 hover:bg-elevated">
          <UIcon
            name="i-lucide-message-square-text"
            class="mt-0.5 size-4 shrink-0"
            :class="showHints ? 'text-primary' : 'text-dimmed'"
          />
          <span class="min-w-0 flex-1">
            <span
              class="block text-sm font-medium"
              :class="showHints ? 'text-highlighted' : 'text-muted'"
            >{{ t('layout.showHints') }}</span>
            <span class="block text-xs text-dimmed">{{ t('layout.showHintsDescription') }}</span>
          </span>
          <USwitch
            v-model="showHints"
            size="sm"
            class="mt-0.5"
            :aria-label="t('layout.showHints')"
          />
        </label>
        <div class="flex items-center justify-between gap-3 border-t border-default px-4 py-2.5">
          <span class="text-xs text-dimmed">{{ t('layout.savedHint') }}</span>
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-rotate-ccw"
            :label="t('layout.showAll')"
            :disabled="!hidden.length"
            @click="showAll(page)"
          />
        </div>
      </div>
    </template>
  </UPopover>
</template>
