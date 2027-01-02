<script setup lang="ts">
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import type { ResistanceRow } from '~/utils/resistances'

/** How every resistance comes about, with what is missing up to the maximum. */
defineProps<{ rows: ResistanceRow[] }>()

const { t, locale } = useI18n()
const { resistanceName, atLeast, totalText, distanceOf } = useResistanceTexts()

const COLUMNS = ['gear', 'bonus', 'rest', 'penalty', 'total', 'maximum'] as const
const number = (value: number) => value.toLocaleString(locale.value)
</script>

<template>
  <div class="@container">
    <table class="w-full border-collapse text-xs tabular-nums @md:text-sm">
      <caption class="sr-only">
        {{ t('armoury.resistances.caption') }}
      </caption>
      <thead>
        <tr class="border-y border-default font-condensed text-[11px] text-muted @md:text-xs">
          <th
            scope="col"
            class="py-1.5 text-left font-medium"
          >
            <span class="sr-only">{{ t('armoury.resistances.title') }}</span>
          </th>
          <th
            v-for="column in COLUMNS"
            :key="column"
            scope="col"
            class="px-0.5 py-1.5 text-right font-medium last:pr-0 @md:px-1.5"
          >
            {{ t(`armoury.resistances.columns.${column}`) }}
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-default">
        <tr
          v-for="row in rows"
          :key="row.resistance"
          class="align-top"
        >
          <th
            scope="row"
            class="py-2 pr-1 text-left font-normal"
          >
            <span class="flex items-center gap-1.5 whitespace-nowrap @md:gap-2.5">
              <ItemEditorThemeIcon
                :theme="row.resistance"
                class="@max-xs:hidden"
              />
              {{ resistanceName(row.resistance) }}
            </span>
          </th>
          <td class="px-0.5 py-2 text-right @md:px-1.5">
            {{ atLeast(number(row.gear), row.limit) }}
          </td>
          <td class="px-0.5 py-2 text-right @md:px-1.5">
            {{ number(row.bonus) }}
          </td>
          <td class="px-0.5 py-2 text-right @md:px-1.5">
            <template v-if="row.rest !== undefined">
              {{ number(row.rest) }}
            </template>
            <span
              v-else
              class="text-muted"
              :title="t('armoury.resistances.restUnknown')"
            ><span aria-hidden="true">–</span><span class="sr-only">{{ t('armoury.resistances.restUnknown') }}</span></span>
          </td>
          <td class="px-0.5 py-2 text-right @md:px-1.5">
            {{ number(row.penalty ? -row.penalty : 0) }}
          </td>
          <td class="px-0.5 py-2 text-right whitespace-nowrap @md:px-1.5">
            <span class="font-semibold text-highlighted">{{ totalText(row).join(' ') }}</span>
            <span
              class="block text-[11px] leading-4 @md:text-xs"
              :class="distanceOf(row).class"
            >{{ distanceOf(row).text }}</span>
          </td>
          <td class="py-2 pl-0.5 text-right @md:pl-1.5">
            {{ atLeast(number(row.maximum), row.maximumLimit) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
