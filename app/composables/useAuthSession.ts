import type { AuthSessionResponse } from '~~/shared/types/poe'
import { sanitizeReturnTo } from '~~/shared/utils/returnTo'
import { hasRole } from '~~/shared/utils/authRole'
import { canOpenServerInfo } from '~/utils/adminAccess'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useDemoBuild } from '~/composables/useDemoBuild'

const signedOut = (): AuthSessionResponse => ({ method: null, role: null, name: null })

/** Login of this visitor (docs/authentication.md); everything stays off without a configured login. */
export function useAuthSession() {
  const { config } = useAppFeatures()
  const baseURL = useRuntimeConfig().app.baseURL.replace(/\/$/, '')
  const { data } = useFetch<AuthSessionResponse>('/api/auth/session', {
    key: 'auth-session',
    default: signedOut,
    immediate: !useDemoBuild()
  })
  const session = computed(() => data.value ?? signedOut())
  const signedIn = computed(() => session.value.role !== null)

  /** Asks whether this visitor is still signed in, e.g. after the server refused a request. Keeps the last answer when offline. */
  async function refreshSession() {
    if (!signedIn.value) return
    const current = await $fetch<AuthSessionResponse>('/api/auth/session').catch(() => null)
    if (current) data.value = current
  }

  /** Leaves the app for the provider and comes back to `returnTo`. */
  async function signIn(returnTo: string) {
    const query = new URLSearchParams({ returnTo: sanitizeReturnTo(returnTo) })
    await navigateTo(`${baseURL}/api/auth/login?${query.toString()}`, { external: true })
  }

  /** Loads the next page from the server, so it is rendered for the new session. */
  async function signInWithPassword(password: string, returnTo: string) {
    await $fetch('/api/auth/password', { method: 'POST', body: { password } })
    await navigateTo(`${baseURL}${sanitizeReturnTo(returnTo)}`, { external: true })
  }

  /** Reloads the page afterwards, so no protected data stays in memory. */
  async function signOut() {
    await $fetch('/api/auth/logout', { method: 'POST' })
    reloadNuxtApp({ force: true })
  }

  /** Ends the sessions of everyone, this one included; the page then leads back to the login. */
  async function endAllSessions() {
    await $fetch('/api/admin/sessions/end', { method: 'POST', body: {} })
    reloadNuxtApp({ force: true })
  }

  return {
    loginMethod: computed(() => session.value.method),
    signedIn,
    isAdmin: computed(() => hasRole(session.value.role, 'admin')),
    userName: computed(() => session.value.name),
    serverInfoVisible: computed(() => canOpenServerInfo(config.value, session.value)),
    refreshSession,
    signIn,
    signInWithPassword,
    signOut,
    endAllSessions
  }
}
