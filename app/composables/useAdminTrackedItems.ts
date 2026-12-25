import type { AdminTrackedItemsResponse, TrackedItemErrors, TrackedItemProfile } from '~~/shared/types/poe'
import { isLoginRequiredError, readAdminError, type AdminFailure } from '~/utils/adminAccess'

export type AdminSaveResult = { ok: true } | { ok: false, failure: AdminFailure, errors: TrackedItemErrors }

/** Tracked items of the admin area; every change sends the file version it was based on. */
export function useAdminTrackedItems() {
  const { data, error, pending, refresh } = useFetch<AdminTrackedItemsResponse>('/api/admin/tracked-items', { key: 'admin-tracked-items' })
  const saving = ref(false)
  const sessionEnded = ref(false)

  async function change(request: () => Promise<AdminTrackedItemsResponse>): Promise<AdminSaveResult> {
    saving.value = true
    try {
      data.value = await request()
      return { ok: true }
    } catch (err) {
      const { failure, errors } = readAdminError(err)
      if (failure === 'login') sessionEnded.value = true
      // The list on screen is outdated or the file is in another state than it shows.
      else if (failure !== 'validation' && failure !== 'failed') await refresh()
      return { ok: false, failure, errors }
    } finally {
      saving.value = false
    }
  }

  const version = () => data.value?.version ?? ''
  const itemUrl = (id: string) => `/api/admin/tracked-items/${encodeURIComponent(id)}`

  return {
    data,
    error,
    pending,
    refresh,
    saving,
    loginRequired: computed(() => sessionEnded.value || isLoginRequiredError(error.value)),
    create: (item: TrackedItemProfile) => change(() =>
      $fetch<AdminTrackedItemsResponse>('/api/admin/tracked-items', { method: 'POST', body: { version: version(), item } })),
    update: (item: TrackedItemProfile) => change(() =>
      $fetch<AdminTrackedItemsResponse>(itemUrl(item.id), { method: 'PUT', body: { version: version(), item } })),
    setEnabled: (id: string, enabled: boolean) => change(() =>
      $fetch<AdminTrackedItemsResponse>(itemUrl(id), { method: 'PUT', body: { version: version(), enabled } })),
    remove: (id: string) => change(() =>
      $fetch<AdminTrackedItemsResponse>(itemUrl(id), { method: 'DELETE', query: { version: version() } }))
  }
}
