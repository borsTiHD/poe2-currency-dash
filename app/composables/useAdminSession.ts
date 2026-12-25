import type { AdminSessionResponse } from '~~/shared/types/poe'
import { sanitizeReturnTo } from '~~/shared/utils/returnTo'
import { canOpenServerInfo } from '~/utils/adminAccess'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useDemoBuild } from '~/composables/useDemoMode'

const signedOut = (): AdminSessionResponse => ({ enabled: false, admin: false, name: null })

/** Admin login of this visitor (docs/authentication.md); everything stays off without a configured OIDC provider. */
export function useAdminSession() {
  const { config } = useAppFeatures()
  const baseURL = useRuntimeConfig().app.baseURL.replace(/\/$/, '')
  const { data } = useFetch<AdminSessionResponse>('/api/auth/session', {
    key: 'admin-session',
    default: signedOut,
    immediate: !useDemoBuild()
  })
  const session = computed(() => data.value ?? signedOut())

  /** Leaves the app for the provider and comes back to `returnTo`. */
  async function signIn(returnTo: string) {
    const query = new URLSearchParams({ returnTo: sanitizeReturnTo(returnTo) })
    await navigateTo(`${baseURL}/api/auth/login?${query.toString()}`, { external: true })
  }

  /** Reloads the page afterwards, so no protected data stays in memory. */
  async function signOut() {
    await $fetch('/api/auth/logout', { method: 'POST' })
    reloadNuxtApp({ force: true })
  }

  /** Ends the sessions of all admins, this one included; the page then leads back to the login. */
  async function endAllSessions() {
    await $fetch('/api/admin/sessions/end', { method: 'POST', body: {} })
    reloadNuxtApp({ force: true })
  }

  return {
    loginEnabled: computed(() => session.value.enabled),
    isAdmin: computed(() => session.value.admin),
    adminName: computed(() => session.value.name),
    serverInfoVisible: computed(() => canOpenServerInfo(config.value, session.value)),
    signIn,
    signOut,
    endAllSessions
  }
}
