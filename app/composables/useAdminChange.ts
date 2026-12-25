import type { TrackedItemErrors } from '~~/shared/types/poe'
import { readAdminError, type AdminFailure } from '~/utils/adminAccess'

export type AdminSaveResult<Errors = TrackedItemErrors> = { ok: true } | { ok: false, failure: AdminFailure, errors: Errors }

/** Sends changes of a list in the admin area and shows the state the server answers with. */
export function useAdminChange<State, Errors extends object>(data: Ref<State | undefined>, refresh: () => Promise<unknown>) {
  const saving = ref(false)
  const sessionEnded = ref(false)

  async function change(request: () => Promise<State>): Promise<AdminSaveResult<Errors>> {
    saving.value = true
    try {
      data.value = await request()
      return { ok: true }
    } catch (err) {
      const { failure, errors } = readAdminError<Errors>(err)
      if (failure === 'login') sessionEnded.value = true
      // The list on screen is outdated or the file is in another state than it shows.
      else if (failure !== 'validation' && failure !== 'failed') await refresh()
      return { ok: false, failure, errors }
    } finally {
      saving.value = false
    }
  }

  return { saving, sessionEnded, change }
}
