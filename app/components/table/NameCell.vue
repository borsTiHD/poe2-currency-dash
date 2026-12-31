<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import type { ExchangeType } from '~~/shared/types/poe'

defineOptions({ inheritAttrs: false })

/** Listeners and other attributes go to the link. Lines below the name go into the slot. */
defineProps<{
  name: string
  image?: string
  /** Detail page; without it the name is plain text. */
  to?: RouteLocationRaw
  /** The link covers the whole table row (the row has to be `relative`). */
  rowLink?: boolean
  /** Shows the watchlist star. */
  item?: { type: ExchangeType, id: string }
  tradeUrl?: string
  /** Width classes of the text column. */
  nameWidth: string
  iconSize?: string
  compact?: boolean
}>()

const { t } = useI18n()
</script>

<template>
  <div
    class="flex min-w-0 items-center"
    :class="compact ? 'gap-2' : 'gap-3'"
  >
    <ItemIcon
      v-if="image"
      :src="image"
      :alt="name"
      class="shrink-0 object-contain"
      :class="iconSize ?? 'size-7'"
      loading="lazy"
    />
    <UIcon
      v-else
      name="i-lucide-coins"
      class="size-5 shrink-0 text-dimmed"
    />
    <div
      class="min-w-0"
      :class="nameWidth"
    >
      <NuxtLink
        v-if="to"
        v-bind="$attrs"
        :to="to"
        :title="name"
        class="block max-w-full text-sm font-medium text-highlighted hover:underline hover:decoration-primary"
        :class="[
          compact ? 'leading-5 break-words whitespace-normal' : 'truncate',
          rowLink ? 'after:absolute after:inset-0 after:content-[\'\'] focus-visible:outline-none focus-visible:after:outline-1 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary' : ''
        ]"
      >
        {{ name }}
      </NuxtLink>
      <span
        v-else
        :title="name"
        class="block text-sm font-medium text-toned"
        :class="compact ? 'leading-5 break-words whitespace-normal' : 'truncate'"
      >{{ name }}</span>
      <slot />
    </div>
    <template v-if="!compact">
      <DashboardWatchlistToggle
        v-if="item"
        :id="item.id"
        :type="item.type"
        :name="name"
        :image="image"
      />
      <UTooltip
        v-if="tradeUrl"
        :text="t('table.openTrade')"
      >
        <a
          :href="tradeUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="relative z-10 inline-flex shrink-0 text-dimmed hover:text-primary"
          :aria-label="t('table.openTrade')"
          @click.stop
        >
          <UIcon
            name="i-lucide-external-link"
            class="size-4"
          />
        </a>
      </UTooltip>
    </template>
  </div>
</template>
