import type { MaybeRefOrGetter } from 'vue'
import { useLeagues } from '~/composables/usePoeApi'
import { resolveLeague } from '~/utils/leagues'
import { compareText } from '~/utils/sort'

/**
 * League list and options of a page. As soon as `ready` (stored settings and URL are applied), a missing or
 * unknown league becomes the current one; a saved league stays as long as the provider serves it.
 */
export function useLeagueSelection(league: Ref<string>, ready: MaybeRefOrGetter<boolean>) {
  const { t } = useI18n()
  const leaguesQuery = useLeagues()

  watchEffect(() => {
    if (!toValue(ready) || !leaguesQuery.data.value?.length) return
    league.value = resolveLeague(league.value, leaguesQuery.data.value)
  })

  const leagueOptions = computed(() => (leaguesQuery.data.value ?? [])
    .map(({ name, isCurrent }) => ({ label: isCurrent ? t('common.currentLeague', { name }) : name, value: name }))
    .sort((a, b) => compareText(a.value, b.value)))

  return { leaguesQuery, leagueOptions }
}
