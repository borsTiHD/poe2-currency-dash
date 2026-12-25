import type { AdminAlertRulesResponse, AlertChannelTestResponse, AlertRuleEntry, AlertRuleErrors } from '~~/shared/types/poe'
import { useAdminChange } from '~/composables/useAdminChange'
import { isLoginRequiredError, readAdminError, type AdminFailure } from '~/utils/adminAccess'

const RULES_URL = '/api/admin/alerts/rules'

/** Alert rules of the admin area; every change sends the file version it was based on. */
export function useAdminAlertRules() {
  const { data, error, pending, refresh } = useFetch<AdminAlertRulesResponse>(RULES_URL, { key: 'admin-alert-rules' })
  const { saving, sessionEnded, change } = useAdminChange<AdminAlertRulesResponse, AlertRuleErrors>(data, refresh)

  const version = () => data.value?.version ?? ''
  const ruleUrl = (id: string) => `${RULES_URL}/${encodeURIComponent(id)}`

  async function testChannel(id: string): Promise<AlertChannelTestResponse | { ok: false, reason: 'refused', failure: AdminFailure }> {
    try {
      return await $fetch<AlertChannelTestResponse>(`/api/admin/alerts/channels/${encodeURIComponent(id)}/test`, { method: 'POST', body: {} })
    } catch (err) {
      const { failure } = readAdminError(err)
      if (failure === 'login') sessionEnded.value = true
      // The channel was removed or turned off in the file.
      if (failure === 'gone') await refresh()
      return { ok: false, reason: 'refused', failure }
    }
  }

  return {
    data,
    error,
    pending,
    saving,
    loginRequired: computed(() => sessionEnded.value || isLoginRequiredError(error.value)),
    testChannel,
    create: (rule: AlertRuleEntry) => change(() =>
      $fetch<AdminAlertRulesResponse>(RULES_URL, { method: 'POST', body: { version: version(), rule } })),
    update: (rule: AlertRuleEntry) => change(() =>
      $fetch<AdminAlertRulesResponse>(ruleUrl(rule.id), { method: 'PUT', body: { version: version(), rule } })),
    setEnabled: (id: string, enabled: boolean) => change(() =>
      $fetch<AdminAlertRulesResponse>(ruleUrl(id), { method: 'PUT', body: { version: version(), enabled } })),
    remove: (id: string) => change(() =>
      $fetch<AdminAlertRulesResponse>(ruleUrl(id), { method: 'DELETE', query: { version: version() } }))
  }
}
