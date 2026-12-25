import type { AdminAlertRulesResponse, AlertRuleEntry, AlertRuleErrors } from '~~/shared/types/poe'
import { useAdminChange } from '~/composables/useAdminChange'
import { isLoginRequiredError } from '~/utils/adminAccess'

const RULES_URL = '/api/admin/alerts/rules'

/** Alert rules of the admin area; every change sends the file version it was based on. */
export function useAdminAlertRules() {
  const { data, error, pending, refresh } = useFetch<AdminAlertRulesResponse>(RULES_URL, { key: 'admin-alert-rules' })
  const { saving, sessionEnded, change } = useAdminChange<AdminAlertRulesResponse, AlertRuleErrors>(data, refresh)

  const version = () => data.value?.version ?? ''
  const ruleUrl = (id: string) => `${RULES_URL}/${encodeURIComponent(id)}`

  return {
    data,
    error,
    pending,
    saving,
    loginRequired: computed(() => sessionEnded.value || isLoginRequiredError(error.value)),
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
