import type { AdminErrorCode, AdminErrorData, AdminSessionResponse, AppConfigResponse, LoginFailureReason, TrackedItemErrors } from '~~/shared/types/poe'

const FAILURE_REASONS: readonly LoginFailureReason[] = ['expired', 'denied', 'unavailable', 'failed', 'noGroups', 'forbidden']

export function parseLoginFailure(value: unknown): LoginFailureReason | null {
  return FAILURE_REASONS.find(reason => reason === value) ?? null
}

/** Whether links to the server info make sense for this visitor; the API checks the access itself. */
export function canOpenServerInfo(
  config: Pick<AppConfigResponse, 'serverInfoEnabled' | 'serverInfoAccess'>,
  session: Pick<AdminSessionResponse, 'admin'>
): boolean {
  return config.serverInfoEnabled && (config.serverInfoAccess !== 'admin' || session.admin)
}

/** The session ended (or was never there) while a protected page is open. */
export function isLoginRequiredError(error: unknown): boolean {
  return (error as { statusCode?: unknown } | null | undefined)?.statusCode === 401
}

const ADMIN_ERROR_CODES: readonly AdminErrorCode[] = ['conflict', 'readOnly', 'invalid', 'unreadable', 'writeFailed', 'validation']

/** `login` = the session ended, `gone` = the entry no longer exists, `failed` = anything without a known reason. */
export type AdminFailure = AdminErrorCode | 'login' | 'gone' | 'failed'

/** Reason of a refused change from the error of `$fetch` (the response body carries `AdminErrorData` as `data`). */
export function readAdminError(error: unknown): { failure: AdminFailure, errors: TrackedItemErrors } {
  if (isLoginRequiredError(error)) return { failure: 'login', errors: {} }
  const details = (error as { data?: { data?: Partial<AdminErrorData> } } | null | undefined)?.data?.data
  const code = ADMIN_ERROR_CODES.find(entry => entry === details?.code)
  if (code) return { failure: code, errors: details?.errors ?? {} }
  return { failure: (error as { statusCode?: unknown } | null | undefined)?.statusCode === 404 ? 'gone' : 'failed', errors: {} }
}
